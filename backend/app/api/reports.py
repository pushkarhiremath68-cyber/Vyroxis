"""Security report summary, PDF, and CSV export endpoints."""

from datetime import datetime, timezone
from flask import Blueprint, Response, jsonify
from app.db import get_db
from app.services.report_service import build_report_summary, generate_csv_report, generate_pdf_report
from app.utils.auth import auth_required

reports_bp = Blueprint("reports", __name__, url_prefix="/api/reports")


@reports_bp.route("/summary", methods=["GET"])
@auth_required
def summary():
    db = get_db()
    return jsonify(build_report_summary(db)), 200


@reports_bp.route("/export/csv", methods=["GET"])
@auth_required
def export_csv():
    db = get_db()
    csv_text = generate_csv_report(db)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    return Response(
        csv_text,
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="vyroxis_security_report_{stamp}.csv"',
            "Cache-Control": "no-store",
        },
    )


@reports_bp.route("/export/pdf", methods=["GET"])
@auth_required
def export_pdf():
    db = get_db()
    pdf_bytes = generate_pdf_report(db)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="vyroxis_security_report_{stamp}.pdf"',
            "Cache-Control": "no-store",
        },
    )
