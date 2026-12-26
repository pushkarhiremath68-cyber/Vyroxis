"""Alerts list, detail, and simulated/triage action endpoints backed by Firestore."""

import time
from flask import Blueprint, g, jsonify, request
from app.firestore_db import commit_writes_atomic, get_fs, get_owner_doc, list_owner_docs, utc_now_iso
from app.utils.auth import auth_required
from app.utils.validators import VALID_ALERT_ACTIONS, clamp_pagination

alerts_bp = Blueprint("alerts", __name__, url_prefix="/api/alerts")

_ACTION_MAP = {
    "block_ip_simulated": {
        "status": "Blocked (Simulated)",
        "label": "Block IP (Simulated)",
        "default_note": "Simulated IP block recorded. No real firewall or network rules were modified.",
    },
    "resolve": {
        "status": "Resolved",
        "label": "Resolve",
        "default_note": "Alert marked as resolved by operator.",
    },
    "false_positive": {
        "status": "False Positive",
        "label": "False positive",
        "default_note": "Alert dismissed as a false positive.",
    },
    "reopen": {
        "status": "Open",
        "label": "Reopen",
        "default_note": "Alert reopened for manual review.",
    },
}

_SEV_RANK = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}


@alerts_bp.route("", methods=["GET"])
@auth_required
def list_alerts():
    uid = g.current_user["uid"]
    page, per_page = clamp_pagination(request.args.get("page"), request.args.get("per_page", 15))
    severity = str(request.args.get("severity", "")).strip()
    status = str(request.args.get("status", "")).strip()
    search = str(request.args.get("search", "")).strip().lower()

    all_alerts = list_owner_docs("alerts", uid)
    # Sort newest first within Open/non-Open and severity tiers
    all_alerts.sort(key=lambda a: (a.get("timestamp") or "", a.get("seq") or 0), reverse=True)
    all_alerts.sort(key=lambda a: (0 if a.get("status") == "Open" else 1, _SEV_RANK.get(a.get("severity"), 9)))

    open_count = sum(1 for a in all_alerts if a.get("status") == "Open")

    filtered = []
    for a in all_alerts:
        if severity and severity != "All" and a.get("severity") != severity:
            continue
        if status and status != "All" and a.get("status") != status:
            continue
        if search:
            haystack = " ".join([
                str(a.get("source_ip", "")),
                str(a.get("dest_ip", "")),
                str(a.get("protocol", "")),
                str(a.get("category", "")),
                str(a.get("triage_reason", "")),
                str(a.get("explanation", "")),
            ]).lower()
            if search not in haystack:
                continue
        filtered.append(a)

    total = len(filtered)
    pages = max(1, (total + per_page - 1) // per_page)
    page = min(page, pages)
    start = (page - 1) * per_page

    return jsonify({
        "items": filtered[start : start + per_page],
        "open_count": open_count,
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": pages,
        },
    }), 200


@alerts_bp.route("/<string:alert_id>", methods=["GET"])
@auth_required
def get_alert(alert_id: str):
    row = get_owner_doc("alerts", alert_id, g.current_user["uid"])
    if not row:
        return jsonify({"error": "Alert not found"}), 404
    return jsonify(row), 200


@alerts_bp.route("/<string:alert_id>/actions", methods=["POST"])
@auth_required
def perform_alert_action(alert_id: str):
    uid = g.current_user["uid"]
    alert = get_owner_doc("alerts", alert_id, uid)
    if not alert:
        return jsonify({"error": "Alert not found"}), 404

    data = request.get_json(silent=True)
    if data is None:
        data = {}
    if not isinstance(data, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    action = str(data.get("action", "")).strip()
    note = str(data.get("note", "")).strip()[:500]
    if action not in VALID_ALERT_ACTIONS:
        return jsonify({"error": f"action must be one of: {', '.join(sorted(VALID_ALERT_ACTIONS))}"}), 400

    cfg = _ACTION_MAP[action]
    now = utc_now_iso()
    db = get_fs()

    alert_ref = db.collection("alerts").document(alert_id)
    patch = {"status": cfg["status"], "updated_at": now}

    history_ref = db.collection("action_history").document()
    history_doc = {
        "ownerId": uid,
        "seq": int(time.time() * 1000),
        "alert_id": alert_id,
        "source_ip": alert.get("source_ip", ""),
        "severity": alert.get("severity", "Low"),
        "action": action,
        "action_label": cfg["label"],
        "is_simulated": action == "block_ip_simulated",
        "new_status": cfg["status"],
        "note": note or cfg["default_note"],
        "actor_email": g.current_user.get("email", ""),
        "actor_name": g.current_user.get("full_name", "Operator"),
        "created_at": now,
    }

    commit_writes_atomic(db, [
        (alert_ref, patch, True),
        (history_ref, history_doc, False),
    ])
    history_doc["id"] = history_ref.id

    return jsonify({
        "message": f"{cfg['label']} saved." + (" (Simulated only)" if action == "block_ip_simulated" else ""),
        "alert": {**alert, **patch},
        "history_entry": history_doc,
    }), 201
