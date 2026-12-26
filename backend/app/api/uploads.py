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


def _parse_bool(raw_value: object, default: bool = True) -> bool:
    if raw_value is None or str(raw_value).strip() == "":
        return default
    if isinstance(raw_value, bool):
        return raw_value
    val = str(raw_value).strip().lower()
    if val in ("true", "1", "yes", "on"):
        return True
    if val in ("false", "0", "no", "off"):
        return False
    raise ValueError("auto_triage must be true or false.")


def _process_and_persist(
    uid: str,
    filename: str,
    content: bytes,
    contamination: float,
    is_sample: bool = False,
    auto_triage: bool = True,
):
    clean_name = safe_filename(filename)
    try:
        valid_rows, messages, fmt, skipped_count = parse_uploaded_logs(clean_name, content)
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
                "ml_anomaly": ev.get("ml_anomaly", ev["is_anomaly"]),
                "detection_source": ev.get("detection_source", "ML"),
                "severity": ev["severity"],
            },
            False,
        ))

    alert_count = 0
    auto_blocked = 0
    auto_resolved = 0
    needs_review = 0

    for al in alert_candidates:
        ev_idx = al["event_index"]
        al_ref = db.collection("alerts").document()
        alert_count += 1

        decision = al.get("triage_decision", "needs_review")
        status = "Open"
        is_auto_triaged = False
        history_action = None
        history_label = None
        is_simulated = False

        if auto_triage and decision == "auto_block_simulated":
            status = "Auto-Blocked (Simulated)"
            is_auto_triaged = True
            auto_blocked += 1
            history_action = "auto_block_ip_simulated"
            history_label = "Auto-Blocked (Simulated)"
            is_simulated = True
        elif auto_triage and decision == "auto_resolve":
            status = "Auto-Resolved"
            is_auto_triaged = True
            auto_resolved += 1
            history_action = "auto_resolve"
            history_label = "Auto-Resolved"
            is_simulated = False
        else:
            needs_review += 1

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
                "category": al.get("category", "Unusual Traffic Pattern"),
                "detection_source": al.get("detection_source", "ML"),
                "anomaly_score": al["anomaly_score"],
                "status": status,
                "is_auto_triaged": is_auto_triaged,
                "triage_decision": decision,
                "triage_confidence": al.get("triage_confidence", "Low"),
                "triage_reason": al.get("triage_reason", ""),
                "recommended_action": al.get("recommended_action", "resolve"),
                "recommended_label": al.get("recommended_label", "Review Traffic"),
                "explanation": al["explanation"],
                "feature_comparisons": al["feature_comparisons"],
                "event_values": al["event_values"],
                "created_at": now,
                "updated_at": now,
            },
            False,
        ))

        if history_action is not None:
            hist_ref = db.collection("action_history").document()
            operations.append((
                hist_ref,
                {
                    "ownerId": uid,
                    "seq": seq + ev_idx,
                    "alert_id": al_ref.id,
                    "source_ip": al["source_ip"],
                    "severity": al["severity"],
                    "action": history_action,
                    "action_label": history_label,
                    "is_auto": True,
                    "is_simulated": is_simulated,
                    "new_status": status,
                    "note": (
                        f"[Auto] {al.get('category', 'Alert')}: {al.get('triage_reason', '')}"
                        + (" (Simulated only — no real firewall rules changed.)" if is_simulated else "")
                    ),
                    "actor_email": "auto-triage@vyroxis.local",
                    "actor_name": "Vyroxis Auto-Triage",
                    "created_at": now,
                },
                False,
            ))

    upload_doc = {
        "ownerId": uid,
        "seq": seq,
        "filename": clean_name,
        "format": fmt,
        "is_sample": is_sample,
        "auto_triage": auto_triage,
        "contamination": round(contamination, 2),
        "total_rows": len(valid_rows) + skipped_count,
        "valid_rows": len(valid_rows),
        "skipped_rows": skipped_count,
        "anomalies_found": alert_count,
        "auto_blocked": auto_blocked,
        "auto_resolved": auto_resolved,
        "needs_review": needs_review,
        "created_at": now,
    }
    operations.append((upload_ref, upload_doc, False))

    commit_writes_atomic(db, operations)

    if auto_triage and (auto_blocked > 0 or auto_resolved > 0):
        message = (
            f"Checked {len(valid_rows)} events: {alert_count} alert(s) found — "
            f"{auto_blocked + auto_resolved} auto-handled ({auto_blocked} simulated block, {auto_resolved} resolved), "
            f"{needs_review} need review."
        )
    else:
        message = f"Analyzed {len(valid_rows)} events and flagged {alert_count} unusual alert(s)."

    return jsonify({
        "upload": {**upload_doc, "id": upload_id},
        "validation_errors": messages,
        "validation_warnings": row_warnings,
        "message": message,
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
        auto_triage = _parse_bool(data.get("auto_triage", True), default=True)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return _process_and_persist(
        uid=uid,
        filename="vyroxis_sample_logs.csv",
        content=sample_csv_text().encode("utf-8"),
        contamination=contamination,
        is_sample=True,
        auto_triage=auto_triage,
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
        auto_triage = _parse_bool(request.form.get("auto_triage", "true"), default=True)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    content = file.read()
    return _process_and_persist(
        uid=uid,
        filename=filename,
        content=content,
        contamination=contamination,
        is_sample=False,
        auto_triage=auto_triage,
    )
