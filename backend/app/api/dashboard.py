"""Dashboard KPI and single trend-chart endpoints backed by Firestore."""

from collections import defaultdict
from datetime import datetime, timezone
from flask import Blueprint, g, jsonify
from app.firestore_db import list_owner_docs
from app.utils.auth import auth_required

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


def _parse_iso(ts: str) -> datetime | None:
    if not ts:
        return None
    try:
        norm = ts[:-1] + "+00:00" if ts[-1] in ("Z", "z") else ts
        dt = datetime.fromisoformat(norm)
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    except ValueError:
        return None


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

    # Group by day when actual elapsed span exceeds 48 hours, otherwise by hour
    parsed_times = [dt for dt in (_parse_iso(str(e.get("timestamp", ""))) for e in events) if dt is not None]
    if len(parsed_times) >= 2:
        span_hours = (max(parsed_times) - min(parsed_times)).total_seconds() / 3600.0
        by_day = span_hours > 48.0
    else:
        by_day = False

    buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "anomalies": 0})
    for e in events:
        dt = _parse_iso(str(e.get("timestamp", "")))
        if dt is not None:
            key = dt.strftime("%Y-%m-%d") if by_day else dt.strftime("%Y-%m-%dT%H")
        else:
            raw = str(e.get("timestamp", ""))
            key = raw[:10] if by_day else raw[:13]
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
