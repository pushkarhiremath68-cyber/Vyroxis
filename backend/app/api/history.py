"""Action history endpoint backed by Firestore."""

from flask import Blueprint, g, jsonify, request
from app.firestore_db import list_owner_docs
from app.utils.auth import auth_required
from app.utils.validators import clamp_pagination

history_bp = Blueprint("history", __name__, url_prefix="/api/history")


@history_bp.route("", methods=["GET"])
@auth_required
def list_history():
    uid = g.current_user["uid"]
    page, per_page = clamp_pagination(request.args.get("page"), request.args.get("per_page", 20))
    items = list_owner_docs("action_history", uid)
    items.sort(key=lambda h: (h.get("created_at") or "", h.get("seq") or 0), reverse=True)

    total = len(items)
    start = (page - 1) * per_page
    return jsonify({
        "items": items[start : start + per_page],
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": max(1, (total + per_page - 1) // per_page),
        },
    }), 200
