"""Action history endpoint backed by Firestore with action and search filtering."""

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
    action_filter = str(request.args.get("action", "")).strip()
    search = str(request.args.get("search", "")).strip().lower()

    items = list_owner_docs("action_history", uid)
    items.sort(key=lambda h: (h.get("created_at") or "", h.get("seq") or 0), reverse=True)

    filtered = []
    for h in items:
        if action_filter and action_filter != "All" and h.get("action") != action_filter:
            continue
        if search:
            haystack = " ".join([
                str(h.get("source_ip", "")),
                str(h.get("note", "")),
                str(h.get("alert_id", "")),
                str(h.get("action_label", "")),
                str(h.get("actor_name", "")),
            ]).lower()
            if search not in haystack:
                continue
        filtered.append(h)

    total = len(filtered)
    pages = max(1, (total + per_page - 1) // per_page)
    page = min(page, pages)
    start = (page - 1) * per_page

    return jsonify({
        "items": filtered[start : start + per_page],
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": pages,
        },
    }), 200
