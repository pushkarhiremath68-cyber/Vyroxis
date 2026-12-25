"""Demo Mode monitoring controls and safe read-only Scapy status endpoints."""

from flask import Blueprint, jsonify, request
from app.services.network_monitor import check_scapy_status, demo_monitor
from app.utils.auth import auth_required

monitor_bp = Blueprint("monitor", __name__, url_prefix="/api/monitor")


@monitor_bp.route("/status", methods=["GET"])
@auth_required
def status():
    return jsonify({
        "demo_monitor": demo_monitor.status(),
        "scapy": check_scapy_status(),
    }), 200


@monitor_bp.route("/scapy-status", methods=["GET"])
@auth_required
def scapy_status():
    return jsonify(check_scapy_status()), 200


@monitor_bp.route("/start-demo", methods=["POST"])
@auth_required
def start_demo():
    data = request.get_json(silent=True) or {}
    interval = data.get("interval_seconds")
    burst = data.get("initial_burst", 3)
    try:
        interval_val = float(interval) if interval is not None else None
        burst_val = max(0, min(int(burst), 10))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid interval_seconds or initial_burst value"}), 400

    st = demo_monitor.start(interval_seconds=interval_val, initial_burst=burst_val)
    return jsonify({
        "message": "Demo Mode monitoring started. Generating simulated DEMO DATA events through the ML detector.",
        "demo_monitor": st,
    }), 200


@monitor_bp.route("/stop-demo", methods=["POST"])
@auth_required
def stop_demo():
    st = demo_monitor.stop()
    return jsonify({
        "message": "Demo Mode monitoring stopped.",
        "demo_monitor": st,
    }), 200


@monitor_bp.route("/generate-batch", methods=["POST"])
@auth_required
def generate_batch():
    data = request.get_json(silent=True) or {}
    try:
        count = max(1, min(int(data.get("count", 5)), 20))
    except (TypeError, ValueError):
        return jsonify({"error": "count must be an integer between 1 and 20"}), 400

    scenario = str(data.get("scenario", "")).strip() or None
    allowed = {"normal", "brute_force", "port_scan", "traffic_spike", "exfiltration", "c2_beacon"}
    scenarios = [scenario] * count if scenario in allowed else None

    generated = demo_monitor.generate_batch(count=count, scenarios=scenarios)
    return jsonify({
        "message": f"Generated {len(generated)} DEMO DATA network event(s).",
        "events": generated,
        "demo_monitor": demo_monitor.status(),
    }), 201
