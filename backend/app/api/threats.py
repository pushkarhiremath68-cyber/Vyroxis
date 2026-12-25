"""AI Threats and Machine Learning model metadata/inference/retrain endpoints."""

import json
from flask import Blueprint, jsonify, request
from app.db import get_db, row_to_dict, rows_to_dicts
from app.services.event_pipeline import ingest_event
from app.services.ml_service import get_detector
from app.utils.auth import admin_required, auth_required
from app.utils.validators import clamp_pagination, validate_event_payload

threats_bp = Blueprint("threats", __name__, url_prefix="/api")


def _parse_threat(row: dict) -> dict:
    try:
        row["feature_contributions"] = json.loads(row.pop("feature_contributions_json", "[]") or "[]")
    except json.JSONDecodeError:
        row["feature_contributions"] = []
    row["is_demo"] = bool(row.get("is_demo"))
    return row


@threats_bp.route("/threats", methods=["GET"])
@auth_required
def list_threats():
    db = get_db()
    page, per_page = clamp_pagination(request.args.get("page"), request.args.get("per_page", 12))
    search = str(request.args.get("search", "")).strip()
    severity = str(request.args.get("severity", "")).strip()
    category = str(request.args.get("category", "")).strip()

    clauses, params = [], []
    if search:
        like = f"%{search}%"
        clauses.append("(title LIKE ? OR source_ip LIKE ? OR dest_ip LIKE ? OR explanation LIKE ? OR category LIKE ?)")
        params.extend([like, like, like, like, like])
    if severity and severity != "All":
        clauses.append("severity = ?")
        params.append(severity)
    if category and category != "All":
        clauses.append("category = ?")
        params.append(category)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    total = int(db.execute(f"SELECT COUNT(*) AS c FROM threats {where_sql}", params).fetchone()["c"])
    offset = (page - 1) * per_page

    rows = rows_to_dicts(
        db.execute(
            f"SELECT * FROM threats {where_sql} ORDER BY id DESC LIMIT ? OFFSET ?",
            [*params, per_page, offset],
        ).fetchall()
    )
    categories = [r["category"] for r in db.execute("SELECT DISTINCT category FROM threats ORDER BY category").fetchall()]
    return jsonify({
        "items": [_parse_threat(r) for r in rows],
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": max(1, (total + per_page - 1) // per_page),
        },
        "filters": {"categories": categories},
    }), 200


@threats_bp.route("/threats/<int:threat_id>", methods=["GET"])
@auth_required
def get_threat(threat_id: int):
    db = get_db()
    row = row_to_dict(db.execute("SELECT * FROM threats WHERE id = ?", (threat_id,)).fetchone())
    if not row:
        return jsonify({"error": "Threat record not found"}), 404
    return jsonify(_parse_threat(row)), 200


@threats_bp.route("/ml/info", methods=["GET"])
@auth_required
def ml_info():
    return jsonify(get_detector().get_info()), 200


@threats_bp.route("/ml/predict", methods=["POST"])
@auth_required
def ml_predict():
    data = request.get_json(silent=True) or {}
    payload, error = validate_event_payload(data)
    if error:
        return jsonify({"error": error}), 400

    db = get_db()
    sensitivity_row = db.execute("SELECT value FROM system_settings WHERE key = 'detection_sensitivity'").fetchone()
    try:
        sensitivity = float(sensitivity_row["value"]) if sensitivity_row else 0.0
    except ValueError:
        sensitivity = 0.0

    analysis = get_detector().analyze(payload, sensitivity_offset=sensitivity)
    saved_result = None
    if data.get("save_to_db"):
        saved_result = ingest_event(db, payload, is_demo=True, commit=True)

    return jsonify({
        "input": payload,
        "prediction": analysis,
        "saved": saved_result,
    }), 200


@threats_bp.route("/ml/retrain", methods=["POST"])
@admin_required
def ml_retrain():
    data = request.get_json(silent=True) or {}
    try:
        contamination = float(data.get("contamination", 0.14))
        if contamination < 0.02 or contamination > 0.40:
            return jsonify({"error": "contamination must be between 0.02 and 0.40"}), 400
    except (TypeError, ValueError):
        return jsonify({"error": "contamination must be a numeric value"}), 400

    metadata = get_detector().retrain(contamination=contamination)
    return jsonify({"message": "Isolation Forest model retrained successfully", "metadata": metadata}), 200
