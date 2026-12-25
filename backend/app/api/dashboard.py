"""Dashboard KPI and single trend-chart endpoints backed by Firestore."""

from collections import defaultdict
from flask import Blueprint, g, jsonify
from app.firestore_db import list_owner_docs
from app.utils.auth import auth_required

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


@dashboard_bp.route("/summary", methods=["GET"])
@auth_required
def summary():
    uid = g.current_user["uid"]
    events = list_owner_docs("events", uid)
    alerts = list_owner_docs("alerts", uid)

    total_events = len(events)
    anomalies = sum(1 for e in events if e.get("is_anomaly"))
    open_alerts = sum(1 for a in alerts if a.get("status") == "Open")

    return jsonify({
        "total_events": total_events,
        "anomalies": anomalies,
        "open_alerts": open_alerts,
    }), 200


@dashboard_bp.route("/charts", methods=["GET"])
@auth_required
def charts():
    uid = g.current_user["uid"]
    events = list_owner_docs("events", uid)

    if not events:
        return jsonify({"trend": []}), 200

    # Group by day if events span > 48h, otherwise by hour
    timestamps = sorted(str(e.get("timestamp", "")) for e in events if e.get("timestamp"))
    unique_days = {t[:10] for t in timestamps if len(t) >= 10}
    by_day = len(unique_days) > 2

    buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "anomalies": 0})
    for e in events:
        ts = str(e.get("timestamp", ""))
        key = ts[:10] if by_day else ts[:13]
        if not key:
            continue
        buckets[key]["total"] += 1
        if e.get("is_anomaly"):
            buckets[key]["anomalies"] += 1

    trend = []
    for key in sorted(buckets.keys()):
        label = key if by_day else f"{key[5:10]} {key[11:13]}:00"
        trend.append({
            "bucket": key,
            "label": label,
            "total": buckets[key]["total"],
            "anomalies": buckets[key]["anomalies"],
        })

    return jsonify({"trend": trend}), 200
