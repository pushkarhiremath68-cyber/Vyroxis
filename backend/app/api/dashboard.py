"""Dashboard KPI, security posture status, and Chart.js analytics endpoints."""

from datetime import datetime, timedelta, timezone
from flask import Blueprint, jsonify
from app.db import get_blocked_ips_set, get_db, rows_to_dicts
from app.services.network_monitor import demo_monitor
from app.utils.auth import auth_required

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


def _compute_security_status(open_critical: int, open_high: int, threats_last_hour: int) -> dict:
    if open_critical >= 3 or threats_last_hour >= 10:
        return {
            "level": "CRITICAL",
            "label": "Critical Risk",
            "description": "Active critical anomalies detected. Immediate triage and simulated containment recommended.",
            "score": max(24, 52 - open_critical * 4),
        }
    if open_critical >= 1 or open_high >= 3:
        return {
            "level": "ELEVATED",
            "label": "Elevated Threat",
            "description": "High-severity threats require analyst investigation and defensive action approval.",
            "score": max(54, 78 - open_critical * 8 - open_high * 2),
        }
    if open_high >= 1:
        return {
            "level": "GUARDED",
            "label": "Guarded",
            "description": "Isolated suspicious events detected. Automated monitoring active.",
            "score": 84,
        }
    return {
        "level": "SECURE",
        "label": "Protected",
        "description": "All monitored endpoints are operating within learned baseline behavior.",
        "score": 96,
    }


@dashboard_bp.route("/summary", methods=["GET"])
@auth_required
def summary():
    db = get_db()
    total_events = int(db.execute("SELECT COUNT(*) AS c FROM network_events").fetchone()["c"])
    threats_detected = int(db.execute("SELECT COUNT(*) AS c FROM threats").fetchone()["c"])
    safe_events = int(db.execute("SELECT COUNT(*) AS c FROM network_events WHERE is_anomaly = 0").fetchone()["c"])
    suspicious_events = int(db.execute("SELECT COUNT(*) AS c FROM network_events WHERE is_anomaly = 1").fetchone()["c"])
    devices_monitored = int(
        db.execute(
            """
            SELECT COUNT(*) AS c FROM (
                SELECT source_ip AS ip FROM network_events WHERE source_ip != ''
                UNION
                SELECT dest_ip AS ip FROM network_events WHERE dest_ip != ''
            )
            """
        ).fetchone()["c"]
    )
    critical_alerts = int(
        db.execute("SELECT COUNT(*) AS c FROM alerts WHERE severity = 'Critical' AND status != 'Resolved'").fetchone()["c"]
    )
    open_high_alerts = int(
        db.execute("SELECT COUNT(*) AS c FROM alerts WHERE severity = 'High' AND status != 'Resolved'").fetchone()["c"]
    )
    open_alerts = int(db.execute("SELECT COUNT(*) AS c FROM alerts WHERE status != 'Resolved'").fetchone()["c"])
    open_incidents = int(
        db.execute("SELECT COUNT(*) AS c FROM incidents WHERE status IN ('Open', 'Investigating')").fetchone()["c"]
    )
    blocked_ips = get_blocked_ips_set(db)

    one_hour_ago = (datetime.now(timezone.utc) - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    threats_last_hour = int(
        db.execute("SELECT COUNT(*) AS c FROM threats WHERE detected_at >= ?", (one_hour_ago,)).fetchone()["c"]
    )

    security_status = _compute_security_status(critical_alerts, open_high_alerts, threats_last_hour)

    recent_incidents = rows_to_dicts(
        db.execute(
            """
            SELECT id, title, severity, status, source_ip, dest_ip, created_at, updated_at, is_demo
            FROM incidents
            ORDER BY created_at DESC
            LIMIT 6
            """
        ).fetchall()
    )
    recent_alerts = rows_to_dicts(
        db.execute(
            """
            SELECT id, title, severity, status, created_at, is_demo
            FROM alerts
            ORDER BY created_at DESC
            LIMIT 5
            """
        ).fetchall()
    )

    return jsonify({
        "kpis": {
            "devices_monitored": devices_monitored,
            "total_events": total_events,
            "threats_detected": threats_detected,
            "critical_alerts": critical_alerts,
            "safe_events": safe_events,
            "suspicious_events": suspicious_events,
            "open_alerts": open_alerts,
            "open_incidents": open_incidents,
            "blocked_ips_count": len(blocked_ips),
            "threats_last_hour": threats_last_hour,
        },
        "security_status": security_status,
        "demo_monitor": demo_monitor.status(),
        "recent_incidents": recent_incidents,
        "recent_alerts": recent_alerts,
        "data_label": "DEMO DATA",
    }), 200


@dashboard_bp.route("/charts", methods=["GET"])
@auth_required
def charts():
    db = get_db()

    # Activity timeline grouped by hour (last 24h) or compact buckets so chart always looks rich
    rows = db.execute(
        """
        SELECT substr(timestamp, 1, 13) AS hour_bucket,
               COUNT(*) AS total,
               SUM(CASE WHEN is_anomaly = 1 THEN 1 ELSE 0 END) AS threats,
               SUM(CASE WHEN is_anomaly = 0 THEN 1 ELSE 0 END) AS safe
        FROM network_events
        GROUP BY hour_bucket
        ORDER BY hour_bucket ASC
        LIMIT 24
        """
    ).fetchall()

    timeline = []
    for r in rows:
        bucket = r["hour_bucket"] or ""
        label = bucket[11:13] + ":00" if len(bucket) >= 13 else bucket
        timeline.append({
            "bucket": bucket,
            "label": label,
            "total": int(r["total"]),
            "threats": int(r["threats"] or 0),
            "safe": int(r["safe"] or 0),
        })

    # Recent pulse (last 14 events grouped into 2-event or single time markers for live responsiveness)
    sev_rows = db.execute(
        "SELECT severity, COUNT(*) AS count FROM threats GROUP BY severity"
    ).fetchall()
    severity_counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    for r in sev_rows:
        severity_counts[r["severity"]] = int(r["count"])

    proto_rows = db.execute(
        "SELECT protocol, COUNT(*) AS count FROM network_events GROUP BY protocol ORDER BY count DESC LIMIT 7"
    ).fetchall()

    cat_rows = db.execute(
        "SELECT category, COUNT(*) AS count FROM threats GROUP BY category ORDER BY count DESC LIMIT 6"
    ).fetchall()

    risk_events = db.execute(
        "SELECT risk_level, COUNT(*) AS count FROM network_events GROUP BY risk_level"
    ).fetchall()
    event_risk_counts = {"Low": 0, "Medium": 0, "High": 0, "Critical": 0}
    for r in risk_events:
        event_risk_counts[r["risk_level"]] = int(r["count"])

    return jsonify({
        "timeline": timeline,
        "severity_distribution": severity_counts,
        "event_risk_distribution": event_risk_counts,
        "protocols": rows_to_dicts(proto_rows),
        "threat_categories": rows_to_dicts(cat_rows),
    }), 200
