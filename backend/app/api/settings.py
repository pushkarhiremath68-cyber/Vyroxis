"""System settings and demo data reset REST API endpoints."""

from datetime import datetime, timezone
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
}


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
                if num < -0.15 or num > 0.15:
                    return jsonify({"error": "detection_sensitivity must be between -0.15 and 0.15"}), 400
                updates[key] = str(round(num, 3))
            except (TypeError, ValueError):
                return jsonify({"error": "detection_sensitivity must be numeric"}), 400
        elif key == "demo_interval_seconds":
            try:
                num = float(val)
                if num < 1.0 or num > 30.0:
                    return jsonify({"error": "demo_interval_seconds must be between 1.0 and 30.0"}), 400
                updates[key] = str(round(num, 1))
            except (TypeError, ValueError):
                return jsonify({"error": "demo_interval_seconds must be numeric"}), 400
        elif key in ("auto_incident_high", "demo_mode_enabled"):
            updates[key] = "true" if str(val).lower() in ("true", "1", "yes") else "false"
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
