"""Incident management and safe simulated defensive response REST APIs."""

from datetime import datetime, timezone
from flask import Blueprint, g, jsonify, request
from app.db import get_blocked_ips_set, get_db, row_to_dict, rows_to_dicts
from app.utils.auth import auth_required
from app.utils.validators import (
    VALID_ACTION_TYPES,
    VALID_INCIDENT_STATUSES,
    VALID_RISK_LEVELS,
    clamp_pagination,
    is_valid_ip,
)

incidents_bp = Blueprint("incidents", __name__, url_prefix="/api")


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@incidents_bp.route("/incidents", methods=["GET"])
@auth_required
def list_incidents():
    db = get_db()
    page, per_page = clamp_pagination(request.args.get("page"), request.args.get("per_page", 15))
    status = str(request.args.get("status", "")).strip()
    severity = str(request.args.get("severity", "")).strip()
    search = str(request.args.get("search", "")).strip()

    clauses, params = [], []
    if status and status != "All":
        clauses.append("i.status = ?")
        params.append(status)
    if severity and severity != "All":
        clauses.append("i.severity = ?")
        params.append(severity)
    if search:
        like = f"%{search}%"
        clauses.append("(i.title LIKE ? OR i.description LIKE ? OR COALESCE(i.source_ip, '') LIKE ?)")
        params.extend([like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    total = int(db.execute(f"SELECT COUNT(*) AS c FROM incidents i {where_sql}", params).fetchone()["c"])
    offset = (page - 1) * per_page

    rows = rows_to_dicts(
        db.execute(
            f"""
            SELECT i.*,
                   u.full_name AS assigned_to_name,
                   (SELECT COUNT(*) FROM response_actions ra WHERE ra.incident_id = i.id) AS actions_count
            FROM incidents i
            LEFT JOIN users u ON i.assigned_to = u.id
            {where_sql}
            ORDER BY CASE i.status WHEN 'Open' THEN 0 WHEN 'Investigating' THEN 1 WHEN 'Contained' THEN 2 ELSE 3 END,
                     i.id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, per_page, offset],
        ).fetchall()
    )
    blocked_ips = get_blocked_ips_set(db)
    for r in rows:
        r["is_demo"] = bool(r.get("is_demo"))
        r["source_ip_blocked"] = bool(r.get("source_ip") and r["source_ip"] in blocked_ips)

    counts = {
        "open": int(db.execute("SELECT COUNT(*) AS c FROM incidents WHERE status = 'Open'").fetchone()["c"]),
        "investigating": int(db.execute("SELECT COUNT(*) AS c FROM incidents WHERE status = 'Investigating'").fetchone()["c"]),
        "contained": int(db.execute("SELECT COUNT(*) AS c FROM incidents WHERE status = 'Contained'").fetchone()["c"]),
        "resolved": int(db.execute("SELECT COUNT(*) AS c FROM incidents WHERE status = 'Resolved'").fetchone()["c"]),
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


@incidents_bp.route("/incidents/<int:incident_id>", methods=["GET"])
@auth_required
def get_incident(incident_id: int):
    db = get_db()
    inc = row_to_dict(
        db.execute(
            """
            SELECT i.*, u.full_name AS assigned_to_name
            FROM incidents i
            LEFT JOIN users u ON i.assigned_to = u.id
            WHERE i.id = ?
            """,
            (incident_id,),
        ).fetchone()
    )
    if not inc:
        return jsonify({"error": "Incident not found"}), 404
    actions = rows_to_dicts(
        db.execute(
            """
            SELECT ra.*, u.full_name AS approved_by_name
            FROM response_actions ra
            LEFT JOIN users u ON ra.approved_by = u.id
            WHERE ra.incident_id = ?
            ORDER BY ra.id DESC
            """,
            (incident_id,),
        ).fetchall()
    )
    threat = None
    if inc.get("threat_id"):
        threat = row_to_dict(db.execute("SELECT * FROM threats WHERE id = ?", (inc["threat_id"],)).fetchone())
    inc["is_demo"] = bool(inc.get("is_demo"))
    inc["source_ip_blocked"] = bool(inc.get("source_ip") and inc["source_ip"] in get_blocked_ips_set(db))
    inc["response_actions"] = actions
    inc["threat"] = threat
    return jsonify(inc), 200


@incidents_bp.route("/incidents", methods=["POST"])
@auth_required
def create_incident():
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()[:160]
    description = str(data.get("description", "")).strip()[:1500]
    severity = str(data.get("severity", "High")).strip()
    source_ip = str(data.get("source_ip", "")).strip() or None
    dest_ip = str(data.get("dest_ip", "")).strip() or None
    threat_id = data.get("threat_id")
    alert_id = data.get("alert_id")

    if not title:
        return jsonify({"error": "title is required"}), 400
    if severity not in VALID_RISK_LEVELS:
        return jsonify({"error": "severity must be Low, Medium, High, or Critical"}), 400
    if source_ip and not is_valid_ip(source_ip):
        return jsonify({"error": "Invalid source_ip"}), 400
    if dest_ip and not is_valid_ip(dest_ip):
        return jsonify({"error": "Invalid dest_ip"}), 400

    db = get_db()
    now = _now_iso()
    cur = db.execute(
        """
        INSERT INTO incidents (
            threat_id, alert_id, title, description, severity, status,
            assigned_to, source_ip, dest_ip, investigation_notes, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'Open', ?, ?, ?, ?, 1, ?, ?)
        """,
        (
            threat_id, alert_id, title, description or "Manually escalated from monitoring console.",
            severity, g.current_user["id"], source_ip, dest_ip,
            str(data.get("investigation_notes", ""))[:2000], now, now,
        ),
    )
    db.commit()
    inc = row_to_dict(db.execute("SELECT * FROM incidents WHERE id = ?", (cur.lastrowid,)).fetchone())
    inc["is_demo"] = bool(inc.get("is_demo"))
    return jsonify({"message": "Incident created", "incident": inc}), 201


@incidents_bp.route("/incidents/<int:incident_id>", methods=["PATCH"])
@auth_required
def update_incident(incident_id: int):
    db = get_db()
    existing = db.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,)).fetchone()
    if not existing:
        return jsonify({"error": "Incident not found"}), 404

    data = request.get_json(silent=True) or {}
    new_status = data.get("status", existing["status"])
    notes = data.get("investigation_notes", existing["investigation_notes"])

    if new_status not in VALID_INCIDENT_STATUSES:
        return jsonify({"error": f"status must be one of: {', '.join(sorted(VALID_INCIDENT_STATUSES))}"}), 400

    now = _now_iso()
    db.execute(
        """
        UPDATE incidents
        SET status = ?, investigation_notes = ?, assigned_to = COALESCE(assigned_to, ?), updated_at = ?
        WHERE id = ?
        """,
        (new_status, str(notes)[:4000], g.current_user["id"], now, incident_id),
    )

    if existing["threat_id"]:
        threat_map = {"Investigating": "Investigating", "Contained": "Contained", "Resolved": "Mitigated"}
        if new_status in threat_map:
            db.execute("UPDATE threats SET status = ? WHERE id = ?", (threat_map[new_status], existing["threat_id"]))

    db.commit()
    updated = row_to_dict(db.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,)).fetchone())
    updated["is_demo"] = bool(updated.get("is_demo"))
    return jsonify({"message": f"Incident updated to {new_status}", "incident": updated}), 200


@incidents_bp.route("/incidents/<int:incident_id>/actions", methods=["POST"])
@auth_required
def approve_response_action(incident_id: int):
    db = get_db()
    inc = db.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,)).fetchone()
    if not inc:
        return jsonify({"error": "Incident not found"}), 404

    data = request.get_json(silent=True) or {}
    action_type = str(data.get("action_type", "Simulate IP Block")).strip()
    target_ip = str(data.get("target_ip") or inc["source_ip"] or "").strip() or None
    notes = str(data.get("notes", "")).strip()[:1000]

    if action_type not in VALID_ACTION_TYPES:
        return jsonify({"error": f"action_type must be one of: {', '.join(sorted(VALID_ACTION_TYPES))}"}), 400
    if target_ip and not is_valid_ip(target_ip):
        return jsonify({"error": "Invalid target_ip address"}), 400
    if action_type == "Simulate IP Block" and not target_ip:
        return jsonify({"error": "target_ip is required to simulate an IP block"}), 400

    now = _now_iso()
    desc = (
        f"[DEMO SIMULATION] {action_type} applied"
        + (f" for {target_ip}" if target_ip else "")
        + ". No real network or firewall changes were executed."
    )
    status = "Reverted" if action_type == "Unblock IP (Simulated)" else "Simulated"

    cur = db.execute(
        """
        INSERT INTO response_actions (
            incident_id, threat_id, action_type, target_ip, description,
            status, approved_by, is_demo, is_simulated, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
        """,
        (incident_id, inc["threat_id"], action_type, target_ip, desc, status, g.current_user["id"], notes, now),
    )

    if action_type in ("Simulate IP Block", "Isolate Host (Simulated)"):
        db.execute(
            "UPDATE incidents SET status = 'Contained', assigned_to = COALESCE(assigned_to, ?), updated_at = ? WHERE id = ?",
            (g.current_user["id"], now, incident_id),
        )
        if inc["threat_id"]:
            db.execute("UPDATE threats SET status = 'Contained' WHERE id = ?", (inc["threat_id"],))
        if inc["alert_id"]:
            db.execute(
                "UPDATE alerts SET status = 'Resolved', resolved_at = ?, resolved_by = ? WHERE id = ?",
                (now, g.current_user["id"], inc["alert_id"]),
            )
    elif inc["status"] == "Open":
        db.execute("UPDATE incidents SET status = 'Investigating', updated_at = ? WHERE id = ?", (now, incident_id))

    db.commit()
    action_row = row_to_dict(db.execute("SELECT * FROM response_actions WHERE id = ?", (cur.lastrowid,)).fetchone())
    return jsonify({
        "message": f"Defensive action recorded (DEMO SIMULATION): {action_type}",
        "action": action_row,
    }), 201


@incidents_bp.route("/responses/simulate-block", methods=["POST"])
@auth_required
def quick_simulate_block():
    """Simulate blocking (or unblocking) an IP directly from Monitoring or Incident views."""
    db = get_db()
    data = request.get_json(silent=True) or {}
    target_ip = str(data.get("target_ip", "")).strip()
    unblock = bool(data.get("unblock", False))
    notes = str(data.get("notes", "")).strip()[:500]
    incident_id = data.get("incident_id")
    threat_id = data.get("threat_id")

    if not is_valid_ip(target_ip):
        return jsonify({"error": "A valid target_ip is required"}), 400

    now = _now_iso()
    if unblock:
        action_type = "Simulate IP Block"
        status = "Reverted"
        desc = f"[DEMO SIMULATION] Removed simulated block rule for {target_ip}."
    else:
        action_type = "Simulate IP Block"
        status = "Simulated"
        desc = f"[DEMO SIMULATION] Simulated firewall drop policy created for {target_ip}. No real network interfaces modified."

    cur = db.execute(
        """
        INSERT INTO response_actions (
            incident_id, threat_id, action_type, target_ip, description,
            status, approved_by, is_demo, is_simulated, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
        """,
        (incident_id, threat_id, action_type, target_ip, desc, status, g.current_user["id"], notes, now),
    )
    db.commit()
    action_row = row_to_dict(db.execute("SELECT * FROM response_actions WHERE id = ?", (cur.lastrowid,)).fetchone())
    return jsonify({
        "message": f"Simulated {'unblock' if unblock else 'block'} recorded for {target_ip}",
        "action": action_row,
        "blocked_ips": sorted(list(get_blocked_ips_set(db))),
    }), 201


@incidents_bp.route("/responses", methods=["GET"])
@auth_required
def list_responses():
    db = get_db()
    rows = rows_to_dicts(
        db.execute(
            """
            SELECT ra.*, u.full_name AS approved_by_name, i.title AS incident_title
            FROM response_actions ra
            LEFT JOIN users u ON ra.approved_by = u.id
            LEFT JOIN incidents i ON ra.incident_id = i.id
            ORDER BY ra.id DESC
            LIMIT 100
            """
        ).fetchall()
    )
    for r in rows:
        r["is_demo"] = bool(r.get("is_demo"))
        r["is_simulated"] = bool(r.get("is_simulated"))
    return jsonify({
        "items": rows,
        "blocked_ips": sorted(list(get_blocked_ips_set(db))),
    }), 200
