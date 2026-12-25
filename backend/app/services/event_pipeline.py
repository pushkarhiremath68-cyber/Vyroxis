"""Unified event ingestion pipeline: ML scoring, SQLite persistence, alert/incident creation."""

from datetime import datetime, timezone
import json
import sqlite3
from app.db import get_blocked_ips_set, get_setting
from app.services.ml_service import get_detector


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ingest_event(
    conn: sqlite3.Connection,
    raw_event: dict,
    is_demo: bool = True,
    timestamp: str | None = None,
    commit: bool = True,
) -> dict:
    """Analyze an event via Isolation Forest, store it, and create linked threats/alerts/incidents."""
    ts = timestamp or raw_event.get("timestamp") or utc_now_iso()
    detector = get_detector()

    sensitivity_raw = get_setting(conn, "detection_sensitivity", "0.0")
    try:
        sensitivity = float(sensitivity_raw)
    except ValueError:
        sensitivity = 0.0

    auto_incident_high = get_setting(conn, "auto_incident_high", "true").lower() == "true"

    analysis = detector.analyze(raw_event, sensitivity_offset=sensitivity)
    blocked_ips = get_blocked_ips_set(conn)
    src_ip = str(raw_event.get("source_ip", "0.0.0.0"))
    dst_ip = str(raw_event.get("dest_ip", "0.0.0.0"))
    is_blocked = src_ip in blocked_ips

    detection_status = "Blocked (Simulated)" if is_blocked else analysis["detection_status"]
    meta = {
        "source": "DEMO DATA" if is_demo else "LIVE CAPTURE",
        "blocked_rule_matched": is_blocked,
        "derived_features": analysis["derived_features"],
        "category": analysis["category"],
    }

    cur = conn.execute(
        """
        INSERT INTO network_events (
            timestamp, source_ip, dest_ip, source_port, dest_port, protocol, event_type,
            packet_count, bytes_transferred, duration_ms, failed_attempts, flags,
            is_anomaly, anomaly_score, confidence, risk_level, detection_status,
            explanation, feature_contributions_json, is_demo, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            ts,
            src_ip,
            dst_ip,
            int(raw_event.get("source_port", 0)),
            int(raw_event.get("dest_port", 0)),
            str(raw_event.get("protocol", "HTTPS")).upper(),
            str(raw_event.get("event_type", analysis["title"])),
            int(raw_event.get("packet_count", 1)),
            int(raw_event.get("bytes_transferred", 0)),
            float(raw_event.get("duration_ms", 50.0)),
            int(raw_event.get("failed_attempts", 0)),
            str(raw_event.get("flags", "ACK")),
            1 if analysis["is_anomaly"] else 0,
            float(analysis["anomaly_score"]),
            float(analysis["confidence"]),
            analysis["risk_level"],
            detection_status,
            analysis["explanation"],
            json.dumps(analysis["feature_contributions"]),
            1 if is_demo else 0,
            json.dumps(meta),
        ),
    )
    event_id = int(cur.lastrowid)

    threat_id = None
    alert_id = None
    incident_id = None

    if analysis["is_anomaly"]:
        threat_status = "Contained" if is_blocked else "Detected"
        t_cur = conn.execute(
            """
            INSERT INTO threats (
                event_id, title, category, severity, confidence, anomaly_score,
                source_ip, dest_ip, dest_port, protocol, explanation,
                feature_contributions_json, recommended_action, status, is_demo, detected_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event_id,
                analysis["title"],
                analysis["category"],
                analysis["risk_level"],
                float(analysis["confidence"]),
                float(analysis["anomaly_score"]),
                src_ip,
                dst_ip,
                int(raw_event.get("dest_port", 0)),
                str(raw_event.get("protocol", "HTTPS")).upper(),
                analysis["explanation"],
                json.dumps(analysis["feature_contributions"]),
                analysis["recommended_action"],
                threat_status,
                1 if is_demo else 0,
                ts,
            ),
        )
        threat_id = int(t_cur.lastrowid)

        # Create alert for Medium/High/Critical anomalies (or blocked repeats)
        if analysis["risk_level"] in ("Medium", "High", "Critical"):
            msg = (
                f"{analysis['explanation']} Source {src_ip} → {dst_ip}:{raw_event.get('dest_port', 0)}."
            )
            if is_blocked:
                msg += " Traffic matched an active simulated IP block policy."
            a_cur = conn.execute(
                """
                INSERT INTO alerts (
                    threat_id, event_id, title, message, severity, status, is_demo, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    threat_id,
                    event_id,
                    analysis["title"],
                    msg,
                    analysis["risk_level"],
                    "Resolved" if is_blocked else "Open",
                    1 if is_demo else 0,
                    ts,
                ),
            )
            alert_id = int(a_cur.lastrowid)

        # Auto-open an incident for Critical (and optionally High) threats when not already blocked
        should_open_incident = (
            not is_blocked
            and (
                analysis["risk_level"] == "Critical"
                or (auto_incident_high and analysis["risk_level"] == "High")
            )
        )
        if should_open_incident:
            i_cur = conn.execute(
                """
                INSERT INTO incidents (
                    threat_id, alert_id, title, description, severity, status,
                    source_ip, dest_ip, investigation_notes, is_demo, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    threat_id,
                    alert_id,
                    analysis["title"],
                    f"{analysis['explanation']} Recommended: {analysis['recommended_action']}",
                    analysis["risk_level"],
                    "Open",
                    src_ip,
                    dst_ip,
                    "Auto-escalated by Vyroxis autonomous triage policy.",
                    1 if is_demo else 0,
                    ts,
                    ts,
                ),
            )
            incident_id = int(i_cur.lastrowid)

    if commit:
        conn.commit()

    return {
        "event_id": event_id,
        "threat_id": threat_id,
        "alert_id": alert_id,
        "incident_id": incident_id,
        "timestamp": ts,
        "source_ip": src_ip,
        "dest_ip": dst_ip,
        "protocol": str(raw_event.get("protocol", "HTTPS")).upper(),
        "risk_level": analysis["risk_level"],
        "detection_status": detection_status,
        "confidence": analysis["confidence"],
        "anomaly_score": analysis["anomaly_score"],
        "explanation": analysis["explanation"],
        "category": analysis["category"],
        "is_demo": is_demo,
    }
