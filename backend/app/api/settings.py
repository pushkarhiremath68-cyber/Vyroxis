"""System settings and demo data reset REST API endpoints."""

from datetime import datetime, timezone
import math
from pathlib import Path
import sys
from flask import Blueprint, current_app, jsonify, request
from app.db import get_all_settings, get_db
from app.services.network_monitor import check_scapy_status, demo_monitor
from app.utils.auth import admin_required, auth_required

settings_bp = Blueprint("settings", __name__, url_prefix="/api/settings")

ALLOWED_KEYS = {
    "detection_sensitivity",
    "demo_interval_seconds",
    "auto_incident_high",
    "demo_mode_enabled",
    "organization_name",
    "scapy_interface",
    "alert_min_severity",
    "critical_alert_banner",
    "monitoring_mode",
}

VALID_MIN_SEVERITIES = {"Low", "Medium", "High", "Critical"}
VALID_MODES = {"demo", "authorized"}


@settings_bp.route("", methods=["GET"])
@auth_required
def get_settings():
    db = get_db()
    settings = get_all_settings(db)
    return jsonify({
        "settings": settings,
        "scapy": check_scapy_status(),
        "demo_monitor": demo_monitor.status(),
    }), 200


@settings_bp.route("", methods=["PUT"])
@admin_required
def update_settings():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON object"}), 400

    # Validate individual values before updating
    updates = {}
    for key, val in data.items():
        if key not in ALLOWED_KEYS:
            continue
        if key == "detection_sensitivity":
            try:
                num = float(val)
                if not math.isfinite(num) or num < -0.15 or num > 0.15:
                    return jsonify({"error": "detection_sensitivity must be a finite number between -0.15 and 0.15"}), 400
                updates[key] = str(round(num, 3))
            except (TypeError, ValueError):
                return jsonify({"error": "detection_sensitivity must be numeric"}), 400
        elif key == "demo_interval_seconds":
            try:
                num = float(val)
                if not math.isfinite(num) or num < 1.0 or num > 30.0:
                    return jsonify({"error": "demo_interval_seconds must be a finite number between 1.0 and 30.0"}), 400
                updates[key] = str(round(num, 1))
            except (TypeError, ValueError):
                return jsonify({"error": "demo_interval_seconds must be numeric"}), 400
        elif key in ("auto_incident_high", "demo_mode_enabled", "critical_alert_banner"):
            updates[key] = "true" if str(val).lower() in ("true", "1", "yes") else "false"
        elif key == "alert_min_severity":
            sev = str(val).strip().title()
            if sev not in VALID_MIN_SEVERITIES:
                return jsonify({"error": f"alert_min_severity must be one of: {', '.join(sorted(VALID_MIN_SEVERITIES))}"}), 400
            updates[key] = sev
        elif key == "monitoring_mode":
            mode = str(val).strip().lower()
            if mode not in VALID_MODES:
                return jsonify({"error": "monitoring_mode must be 'demo' or 'authorized'"}), 400
            updates[key] = mode
            updates["demo_mode_enabled"] = "true" if mode == "demo" else "false"
        else:
            updates[key] = str(val).strip()[:100]

    db = get_db()
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for k, v in updates.items():
        db.execute(
            """
            INSERT INTO system_settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """,
            (k, v, now_iso),
        )
    db.commit()
    return jsonify({"message": "Settings updated successfully", "settings": get_all_settings(db)}), 200


@settings_bp.route("/reset-demo-data", methods=["POST"])
@admin_required
def reset_demo_data():
    demo_monitor.stop()
    base_dir = Path(__file__).resolve().parents[3]
    db_scripts_dir = str(base_dir / "database")
    if db_scripts_dir not in sys.path:
        sys.path.insert(0, db_scripts_dir)
    from init_db import initialize_database

    db_path = Path(current_app.config["DATABASE_PATH"])
    initialize_database(db_path=db_path, reset=True)
    return jsonify({"message": "Demo database reset and re-seeded with fresh ML-analyzed traffic."}), 200
