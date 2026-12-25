"""Network event monitoring, search/filtering/pagination, and manual ML packet analysis APIs."""

import json
from flask import Blueprint, jsonify, request
from app.db import get_db, row_to_dict, rows_to_dicts
from app.services.event_pipeline import ingest_event
from app.utils.auth import auth_required
from app.utils.validators import clamp_pagination, validate_event_payload

events_bp = Blueprint("events", __name__, url_prefix="/api/events")


def _parse_event_row(row: dict) -> dict:
    try:
        row["feature_contributions"] = json.loads(row.pop("feature_contributions_json", "[]") or "[]")
    except json.JSONDecodeError:
        row["feature_contributions"] = []
    try:
        row["metadata"] = json.loads(row.pop("metadata_json", "{}") or "{}")
    except json.JSONDecodeError:
        row["metadata"] = {}
    row["is_anomaly"] = bool(row.get("is_anomaly"))
    row["is_demo"] = bool(row.get("is_demo"))
    return row


@events_bp.route("", methods=["GET"])
@auth_required
def list_events():
    db = get_db()
    page, per_page = clamp_pagination(request.args.get("page"), request.args.get("per_page", 15))
    search = str(request.args.get("search", "")).strip()
    risk_level = str(request.args.get("risk_level", "")).strip()
    protocol = str(request.args.get("protocol", "")).strip().upper()
    status = str(request.args.get("status", "")).strip()
    event_type = str(request.args.get("event_type", "")).strip()
    anomalies_only = request.args.get("anomalies_only", "").lower() == "true"

    clauses = []
    params = []

    if search:
        like = f"%{search}%"
        clauses.append("(source_ip LIKE ? OR dest_ip LIKE ? OR event_type LIKE ? OR protocol LIKE ? OR explanation LIKE ?)")
        params.extend([like, like, like, like, like])
    if risk_level and risk_level != "All":
        clauses.append("risk_level = ?")
        params.append(risk_level)
    if protocol and protocol != "ALL":
        clauses.append("UPPER(protocol) = ?")
        params.append(protocol)
    if status and status != "All":
        clauses.append("detection_status = ?")
        params.append(status)
    if event_type and event_type != "All":
        clauses.append("event_type = ?")
        params.append(event_type)
    if anomalies_only:
        clauses.append("is_anomaly = 1")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    total = int(db.execute(f"SELECT COUNT(*) AS c FROM network_events {where_sql}", params).fetchone()["c"])

    offset = (page - 1) * per_page
    rows = rows_to_dicts(
        db.execute(
            f"""
            SELECT * FROM network_events
            {where_sql}
            ORDER BY id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, per_page, offset],
        ).fetchall()
    )
    items = [_parse_event_row(r) for r in rows]

    # Distinct options for filter dropdowns
    protocols = [r["protocol"] for r in db.execute("SELECT DISTINCT protocol FROM network_events ORDER BY protocol").fetchall()]
    statuses = [r["detection_status"] for r in db.execute("SELECT DISTINCT detection_status FROM network_events ORDER BY detection_status").fetchall()]

    return jsonify({
        "items": items,
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": max(1, (total + per_page - 1) // per_page),
        },
        "filters": {
            "protocols": protocols,
            "statuses": statuses,
        },
    }), 200


@events_bp.route("/<int:event_id>", methods=["GET"])
@auth_required
def get_event(event_id: int):
    db = get_db()
    row = row_to_dict(db.execute("SELECT * FROM network_events WHERE id = ?", (event_id,)).fetchone())
    if not row:
        return jsonify({"error": "Network event not found"}), 404
    threat = row_to_dict(db.execute("SELECT id, title, category, status, recommended_action FROM threats WHERE event_id = ?", (event_id,)).fetchone())
    data = _parse_event_row(row)
    data["threat"] = threat
    return jsonify(data), 200


@events_bp.route("/analyze", methods=["POST"])
@auth_required
def analyze_and_ingest():
    data = request.get_json(silent=True) or {}
    payload, error = validate_event_payload(data)
    if error:
        return jsonify({"error": error}), 400
    save_flag = bool(data.get("save_to_db", True))
    if save_flag:
        db = get_db()
        result = ingest_event(db, payload, is_demo=True, commit=True)
        full_event = row_to_dict(db.execute("SELECT * FROM network_events WHERE id = ?", (result["event_id"],)).fetchone())
        return jsonify({"saved": True, "result": result, "event": _parse_event_row(full_event) if full_event else None}), 201
    from app.services.ml_service import get_detector
    analysis = get_detector().analyze(payload)
    return jsonify({"saved": False, "analysis": analysis}), 200
