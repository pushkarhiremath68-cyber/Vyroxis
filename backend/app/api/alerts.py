"""Alert management REST API endpoints."""

from datetime import datetime, timezone
import json
from flask import Blueprint, g, jsonify, request
from app.db import get_db, row_to_dict, rows_to_dicts
from app.utils.auth import auth_required
from app.utils.validators import VALID_ALERT_STATUSES, clamp_pagination

alerts_bp = Blueprint("alerts", __name__, url_prefix="/api/alerts")


@alerts_bp.route("", methods=["GET"])
@auth_required
def list_alerts():
    db = get_db()
    page, per_page = clamp_pagination(request.args.get("page"), request.args.get("per_page", 15))
    severity = str(request.args.get("severity", "")).strip()
    status = str(request.args.get("status", "")).strip()
    search = str(request.args.get("search", "")).strip()

    clauses, params = [], []
    if severity and severity != "All":
        clauses.append("a.severity = ?")
        params.append(severity)
    if status and status != "All":
        clauses.append("a.status = ?")
        params.append(status)
    if search:
        like = f"%{search}%"
        clauses.append("(a.title LIKE ? OR a.message LIKE ? OR COALESCE(t.source_ip, '') LIKE ?)")
        params.extend([like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    total = int(
        db.execute(
            f"SELECT COUNT(*) AS c FROM alerts a LEFT JOIN threats t ON a.threat_id = t.id {where_sql}",
            params,
        ).fetchone()["c"]
    )
    offset = (page - 1) * per_page

    rows = rows_to_dicts(
        db.execute(
            f"""
            SELECT a.*,
                   t.source_ip, t.dest_ip, t.dest_port, t.protocol, t.category,
                   t.confidence, t.anomaly_score, t.recommended_action, t.feature_contributions_json,
                   u.full_name AS resolved_by_name
            FROM alerts a
            LEFT JOIN threats t ON a.threat_id = t.id
            LEFT JOIN users u ON a.resolved_by = u.id
            {where_sql}
            ORDER BY CASE a.status WHEN 'Open' THEN 0 WHEN 'Investigated' THEN 1 WHEN 'Acknowledged' THEN 2 ELSE 3 END,
                     CASE a.severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
                     a.id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, per_page, offset],
        ).fetchall()
    )

    for r in rows:
        try:
            r["feature_contributions"] = json.loads(r.pop("feature_contributions_json", "[]") or "[]")
        except json.JSONDecodeError:
            r["feature_contributions"] = []
        r["is_demo"] = bool(r.get("is_demo"))

    counts = {
        "open": int(db.execute("SELECT COUNT(*) AS c FROM alerts WHERE status = 'Open'").fetchone()["c"]),
        "investigated": int(db.execute("SELECT COUNT(*) AS c FROM alerts WHERE status = 'Investigated'").fetchone()["c"]),
        "acknowledged": int(db.execute("SELECT COUNT(*) AS c FROM alerts WHERE status = 'Acknowledged'").fetchone()["c"]),
        "resolved": int(db.execute("SELECT COUNT(*) AS c FROM alerts WHERE status = 'Resolved'").fetchone()["c"]),
        "critical_open": int(db.execute("SELECT COUNT(*) AS c FROM alerts WHERE severity = 'Critical' AND status != 'Resolved'").fetchone()["c"]),
    }

    return jsonify({
        "items": rows,
        "counts": counts,
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": max(1, (total + per_page - 1) // per_page),
        },
    }), 200


@alerts_bp.route("/<int:alert_id>", methods=["GET"])
@auth_required
def get_alert(alert_id: int):
    db = get_db()
    row = row_to_dict(
        db.execute(
            """
            SELECT a.*, t.source_ip, t.dest_ip, t.dest_port, t.protocol, t.category,
                   t.confidence, t.anomaly_score, t.explanation, t.recommended_action,
                   t.feature_contributions_json, u.full_name AS resolved_by_name
            FROM alerts a
            LEFT JOIN threats t ON a.threat_id = t.id
            LEFT JOIN users u ON a.resolved_by = u.id
            WHERE a.id = ?
            """,
            (alert_id,),
        ).fetchone()
    )
    if not row:
        return jsonify({"error": "Alert not found"}), 404
    try:
        row["feature_contributions"] = json.loads(row.pop("feature_contributions_json", "[]") or "[]")
    except json.JSONDecodeError:
        row["feature_contributions"] = []
    row["is_demo"] = bool(row.get("is_demo"))
    return jsonify(row), 200


@alerts_bp.route("/<int:alert_id>", methods=["PATCH"])
@auth_required
def update_alert(alert_id: int):
    db = get_db()
    existing = db.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
    if not existing:
        return jsonify({"error": "Alert not found"}), 404

    data = request.get_json(silent=True) or {}
    new_status = str(data.get("status", "")).strip()
    if new_status not in VALID_ALERT_STATUSES:
        return jsonify({"error": f"status must be one of: {', '.join(sorted(VALID_ALERT_STATUSES))}"}), 400

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if new_status == "Resolved":
        db.execute(
            "UPDATE alerts SET status = ?, resolved_at = ?, resolved_by = ? WHERE id = ?",
            (new_status, now_iso, g.current_user["id"], alert_id),
        )
    else:
        db.execute(
            "UPDATE alerts SET status = ?, resolved_at = NULL, resolved_by = NULL WHERE id = ?",
            (new_status, alert_id),
        )
    db.commit()

    updated = row_to_dict(db.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone())
    updated["is_demo"] = bool(updated.get("is_demo"))
    return jsonify({"message": f"Alert marked as {new_status}", "alert": updated}), 200


@alerts_bp.route("/resolve-all", methods=["POST"])
@auth_required
def resolve_all_alerts():
    db = get_db()
    data = request.get_json(silent=True) or {}
    severity = str(data.get("severity", "")).strip()
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if severity and severity != "All":
        cur = db.execute(
            "UPDATE alerts SET status = 'Resolved', resolved_at = ?, resolved_by = ? WHERE status != 'Resolved' AND severity = ?",
            (now_iso, g.current_user["id"], severity),
        )
    else:
        cur = db.execute(
            "UPDATE alerts SET status = 'Resolved', resolved_at = ?, resolved_by = ? WHERE status != 'Resolved'",
            (now_iso, g.current_user["id"]),
        )
    db.commit()
    return jsonify({"message": f"Resolved {cur.rowcount} alert(s)", "resolved_count": cur.rowcount}), 200
