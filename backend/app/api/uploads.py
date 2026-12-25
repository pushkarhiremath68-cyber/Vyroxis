"""CSV / JSON log upload, validation, Isolation Forest detection, and sample download endpoints."""

import time
from flask import Blueprint, Response, g, jsonify, request
from app.firestore_db import get_fs, list_owner_docs, utc_now_iso, write_batch_docs
from app.services.detector import detect_anomalies
from app.services.sample_logs import sample_csv_text, sample_json_text
from app.utils.auth import auth_required
from app.utils.validators import parse_uploaded_logs

uploads_bp = Blueprint("uploads", __name__, url_prefix="/api/uploads")


@uploads_bp.route("", methods=["GET"])
@auth_required
def list_uploads():
    uid = g.current_user["uid"]
    items = list_owner_docs("uploads", uid)
    items.sort(key=lambda u: (u.get("created_at") or "", u.get("seq") or 0), reverse=True)
    return jsonify({"items": items[:25]}), 200


@uploads_bp.route("/sample/<string:fmt>", methods=["GET"])
def download_sample(fmt: str):
    fmt = fmt.lower()
    if fmt == "csv":
        return Response(
            sample_csv_text(),
            mimetype="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": 'attachment; filename="vyroxis_sample_logs.csv"',
                "Cache-Control": "no-store",
            },
        )
    if fmt == "json":
        return Response(
            sample_json_text(),
            mimetype="application/json; charset=utf-8",
            headers={
                "Content-Disposition": 'attachment; filename="vyroxis_sample_logs.json"',
                "Cache-Control": "no-store",
            },
        )
    return jsonify({"error": "Format must be csv or json"}), 400


@uploads_bp.route("", methods=["POST"])
@auth_required
def upload_and_detect():
    uid = g.current_user["uid"]
    if "file" not in request.files:
        return jsonify({"error": "Attach a .csv or .json file under form field 'file'."}), 400

    file = request.files["file"]
    filename = (file.filename or "").strip()
    if not filename:
        return jsonify({"error": "No file selected."}), 400

    contamination_raw = request.form.get("contamination", "0.10")
    try:
        contamination = float(contamination_raw)
        if contamination < 0.01 or contamination > 0.40:
            return jsonify({"error": "contamination must be between 0.01 and 0.40."}), 400
    except (TypeError, ValueError):
        return jsonify({"error": "contamination must be a valid number."}), 400

    content = file.read()
    try:
        valid_rows, row_errors, fmt = parse_uploaded_logs(filename, content)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not valid_rows:
        return jsonify({
            "error": "No valid log rows found in the file.",
            "validation_errors": row_errors,
        }), 400

    try:
        scored_events, alert_candidates, _baseline = detect_anomalies(valid_rows, contamination=contamination)
    except ValueError as exc:
        return jsonify({
            "error": str(exc),
            "validation_errors": row_errors,
        }), 400

    now = utc_now_iso()
    seq = int(time.time() * 1000)

    db = get_fs()
    upload_ref = db.collection("uploads").document()
    upload_id = upload_ref.id

    event_docs = [
        {
            "ownerId": uid,
            "upload_id": upload_id,
            "seq": seq + i,
            "timestamp": ev["timestamp"],
            "source_ip": ev["source_ip"],
            "dest_ip": ev["dest_ip"],
            "protocol": ev["protocol"],
            "dest_port": ev["dest_port"],
            "packet_count": ev["packet_count"],
            "bytes_transferred": ev["bytes_transferred"],
            "duration_ms": ev["duration_ms"],
            "failed_attempts": ev["failed_attempts"],
            "anomaly_score": ev["anomaly_score"],
            "is_anomaly": ev["is_anomaly"],
            "severity": ev["severity"],
        }
        for i, ev in enumerate(scored_events)
    ]
    event_ids = write_batch_docs("events", event_docs)

    alert_docs = []
    for al in alert_candidates:
        ev_idx = al["event_index"]
        alert_docs.append({
            "ownerId": uid,
            "upload_id": upload_id,
            "event_id": event_ids[ev_idx],
            "seq": seq + ev_idx,
            "timestamp": al["timestamp"],
            "source_ip": al["source_ip"],
            "dest_ip": al["dest_ip"],
            "dest_port": al["dest_port"],
            "protocol": al["protocol"],
            "severity": al["severity"],
            "anomaly_score": al["anomaly_score"],
            "status": "Open",
            "explanation": al["explanation"],
            "feature_comparisons": al["feature_comparisons"],
            "event_values": al["event_values"],
            "created_at": now,
            "updated_at": now,
        })
    if alert_docs:
        write_batch_docs("alerts", alert_docs)

    upload_doc = {
        "ownerId": uid,
        "seq": seq,
        "filename": filename[:120],
        "format": fmt,
        "contamination": round(contamination, 2),
        "total_rows": len(valid_rows) + len(row_errors),
        "valid_rows": len(valid_rows),
        "skipped_rows": len(row_errors),
        "anomalies_found": len(alert_docs),
        "created_at": now,
    }
    upload_ref.set(upload_doc)

    return jsonify({
        "upload": {**upload_doc, "id": upload_id},
        "validation_errors": row_errors,
        "message": f"Processed {len(valid_rows)} events and flagged {len(alert_docs)} anomalies.",
    }), 201
