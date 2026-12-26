"""CSV / JSON log upload, validation, Isolation Forest detection, and sample download/analyze endpoints."""

import math
import time
from flask import Blueprint, Response, g, jsonify, request
from app.firestore_db import commit_writes_atomic, get_fs, list_owner_docs, utc_now_iso
from app.services.detector import detect_anomalies
from app.services.sample_logs import sample_csv_text, sample_json_text
from app.utils.auth import auth_required
from app.utils.validators import parse_uploaded_logs, safe_filename

uploads_bp = Blueprint("uploads", __name__, url_prefix="/api/uploads")


def _parse_contamination(raw_value: object) -> float:
    if raw_value is None or str(raw_value).strip() == "":
        return 0.10
    try:
        contamination = float(raw_value)
    except (TypeError, ValueError):
        raise ValueError("Sensitivity must be a valid number between 0.01 and 0.40.")
    if not math.isfinite(contamination) or contamination < 0.01 or contamination > 0.40:
        raise ValueError("Sensitivity must be a finite number between 0.01 and 0.40.")
    return contamination


def _process_and_persist(uid: str, filename: str, content: bytes, contamination: float, is_sample: bool = False):
    clean_name = safe_filename(filename)
    try:
        valid_rows, messages, fmt = parse_uploaded_logs(clean_name, content)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    row_warnings = [m for m in messages if "ignored " in m and "extra column" in m]
    row_errors = [m for m in messages if m not in row_warnings]

    if not valid_rows:
        return jsonify({
            "error": "No valid log rows found in the file. Check the column names and row values.",
            "validation_errors": row_errors,
            "validation_warnings": row_warnings,
        }), 400

    try:
        scored_events, alert_candidates, _baseline = detect_anomalies(valid_rows, contamination=contamination)
    except ValueError as exc:
        return jsonify({
            "error": str(exc),
            "validation_errors": row_errors,
            "validation_warnings": row_warnings,
        }), 400

    now = utc_now_iso()
    seq = int(time.time() * 1000)

    db = get_fs()
    upload_ref = db.collection("uploads").document()
    upload_id = upload_ref.id

    operations: list[tuple[object, dict, bool]] = []
    event_ids: list[str] = []

    for i, ev in enumerate(scored_events):
        ev_ref = db.collection("events").document()
        event_ids.append(ev_ref.id)
        operations.append((
            ev_ref,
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
            },
            False,
        ))

    alert_count = 0
    for al in alert_candidates:
        ev_idx = al["event_index"]
        al_ref = db.collection("alerts").document()
        alert_count += 1
        operations.append((
            al_ref,
            {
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
            },
            False,
        ))

    skipped_count = len(row_errors)
    upload_doc = {
        "ownerId": uid,
        "seq": seq,
        "filename": clean_name,
        "format": fmt,
        "is_sample": is_sample,
        "contamination": round(contamination, 2),
        "total_rows": len(valid_rows) + skipped_count,
        "valid_rows": len(valid_rows),
        "skipped_rows": skipped_count,
        "anomalies_found": alert_count,
        "created_at": now,
    }
    operations.append((upload_ref, upload_doc, False))

    commit_writes_atomic(db, operations)

    return jsonify({
        "upload": {**upload_doc, "id": upload_id},
        "validation_errors": messages,
        "validation_warnings": row_warnings,
        "message": f"Analyzed {len(valid_rows)} events and flagged {alert_count} unusual alert(s).",
    }), 201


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


@uploads_bp.route("/sample", methods=["POST"])
@auth_required
def analyze_sample():
    """Explicitly triggered by user click ('Try Sample Logs') — runs real validation + Isolation Forest."""
    uid = g.current_user["uid"]
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON body."}), 400
    try:
        contamination = _parse_contamination(data.get("contamination", 0.16))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return _process_and_persist(
        uid=uid,
        filename="vyroxis_sample_logs.csv",
        content=sample_csv_text().encode("utf-8"),
        contamination=contamination,
        is_sample=True,
    )


@uploads_bp.route("", methods=["POST"])
@auth_required
def upload_and_detect():
    uid = g.current_user["uid"]
    if "file" not in request.files:
        return jsonify({"error": "Please choose a .csv or .json file to upload."}), 400

    file = request.files["file"]
    filename = (file.filename or "").strip()
    if not filename:
        return jsonify({"error": "No file selected."}), 400

    try:
        contamination = _parse_contamination(request.form.get("contamination", "0.10"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    content = file.read()
    return _process_and_persist(uid=uid, filename=filename, content=content, contamination=contamination, is_sample=False)
