"""Report generation service: analytics summary, recommendations, ReportLab PDF and CSV exports."""

import csv
from datetime import datetime, timezone
import io
import sqlite3
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from app.db import rows_to_dicts


def build_recommendations(conn: sqlite3.Connection) -> list[dict]:
    """Generate dynamic security improvement recommendations from observed threat categories."""
    cat_rows = conn.execute(
        "SELECT category, COUNT(*) AS cnt FROM threats GROUP BY category ORDER BY cnt DESC"
    ).fetchall()
    categories = {r["category"]: int(r["cnt"]) for r in cat_rows}
    open_crit = conn.execute(
        "SELECT COUNT(*) AS cnt FROM alerts WHERE status != 'Resolved' AND severity = 'Critical'"
    ).fetchone()["cnt"]

    recs = []
    if open_crit > 0:
        recs.append({
            "priority": "Critical",
            "title": "Triage Unresolved Critical Alerts",
            "detail": f"There are {open_crit} unresolved Critical alert(s). Assign SOC analysts, validate source IPs, and apply simulated containment where authorized.",
        })
    if categories.get("Brute Force", 0) > 0:
        recs.append({
            "priority": "High",
            "title": "Enforce MFA & Adaptive Auth Rate Limiting",
            "detail": f"{categories['Brute Force']} brute-force / suspicious login event(s) detected. Enable SSH key-only auth, Fail2ban / progressive lockouts, and MFA on remote endpoints.",
        })
    if categories.get("Data Exfiltration", 0) > 0:
        recs.append({
            "priority": "Critical",
            "title": "Strengthen Egress Filtering & DLP Controls",
            "detail": f"{categories['Data Exfiltration']} potential exfiltration transfer(s) observed. Restrict unexpected outbound destinations and inspect high-volume TLS flows.",
        })
    if categories.get("Port Scan", 0) > 0 or categories.get("Suspicious Connection", 0) > 0:
        total_recon = categories.get("Port Scan", 0) + categories.get("Suspicious Connection", 0)
        recs.append({
            "priority": "Medium",
            "title": "Harden Exposed Ports & Perimeter Firewall",
            "detail": f"{total_recon} reconnaissance / suspicious port probe(s) flagged. Close unused administrative ports (23, 445, 3389, 4444) and segment internal VLANs.",
        })
    if categories.get("Traffic Spike / DDoS", 0) > 0:
        recs.append({
            "priority": "High",
            "title": "Configure Upstream DDoS Scrubbing & Burst Caps",
            "detail": f"{categories['Traffic Spike / DDoS']} traffic spike / flood event(s) recorded. Deploy SYN cookies, UDP rate limits, and automated CDN edge caching.",
        })

    # Baseline enterprise hygiene recommendation
    recs.append({
        "priority": "Low",
        "title": "Periodically Retrain Anomaly Baseline",
        "detail": "Schedule weekly Isolation Forest retraining against vetted normal traffic to prevent model drift as network usage evolves.",
    })
    return recs


def build_report_summary(conn: sqlite3.Connection) -> dict:
    total_events = int(conn.execute("SELECT COUNT(*) AS c FROM network_events").fetchone()["c"])
    threats_total = int(conn.execute("SELECT COUNT(*) AS c FROM threats").fetchone()["c"])
    safe_events = int(conn.execute("SELECT COUNT(*) AS c FROM network_events WHERE is_anomaly = 0").fetchone()["c"])
    suspicious_events = int(conn.execute("SELECT COUNT(*) AS c FROM network_events WHERE is_anomaly = 1").fetchone()["c"])
    devices_monitored = int(
        conn.execute(
            """
            SELECT COUNT(*) AS c FROM (
                SELECT source_ip AS ip FROM network_events WHERE source_ip != ''
                UNION
                SELECT dest_ip AS ip FROM network_events WHERE dest_ip != ''
            )
            """
        ).fetchone()["c"]
    )
    blocked_sim = int(conn.execute("SELECT COUNT(*) AS c FROM network_events WHERE detection_status = 'Blocked (Simulated)'").fetchone()["c"])
    total_bytes = int(conn.execute("SELECT COALESCE(SUM(bytes_transferred), 0) AS s FROM network_events").fetchone()["s"])
    total_packets = int(conn.execute("SELECT COALESCE(SUM(packet_count), 0) AS s FROM network_events").fetchone()["s"])

    sev_rows = conn.execute(
        "SELECT severity, COUNT(*) AS count FROM threats GROUP BY severity"
    ).fetchall()
    severity_dist = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    for r in sev_rows:
        severity_dist[r["severity"]] = int(r["count"])

    proto_rows = conn.execute(
        "SELECT protocol, COUNT(*) AS count FROM network_events GROUP BY protocol ORDER BY count DESC LIMIT 8"
    ).fetchall()
    cat_rows = conn.execute(
        "SELECT category, COUNT(*) AS count FROM threats GROUP BY category ORDER BY count DESC LIMIT 8"
    ).fetchall()
    top_src = conn.execute(
        """
        SELECT source_ip, COUNT(*) AS threat_count,
               SUM(CASE WHEN severity = 'Critical' THEN 1 ELSE 0 END) AS critical_count
        FROM threats
        GROUP BY source_ip
        ORDER BY threat_count DESC
        LIMIT 6
        """
    ).fetchall()
    incidents = rows_to_dicts(
        conn.execute(
            """
            SELECT id, title, severity, status, source_ip, dest_ip, created_at, updated_at, is_demo
            FROM incidents
            ORDER BY created_at DESC
            LIMIT 25
            """
        ).fetchall()
    )
    alerts_open = int(conn.execute("SELECT COUNT(*) AS c FROM alerts WHERE status != 'Resolved'").fetchone()["c"])
    alerts_resolved = int(conn.execute("SELECT COUNT(*) AS c FROM alerts WHERE status = 'Resolved'").fetchone()["c"])
    responses_count = int(conn.execute("SELECT COUNT(*) AS c FROM response_actions").fetchone()["c"])

    return {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "data_label": "Includes DEMO DATA synthetic events for demonstration",
        "overview": {
            "devices_monitored": devices_monitored,
            "total_events": total_events,
            "safe_events": safe_events,
            "suspicious_events": suspicious_events,
            "total_threats": threats_total,
            "blocked_simulated": blocked_sim,
            "total_bytes_transferred": total_bytes,
            "total_packets": total_packets,
            "alerts_open": alerts_open,
            "alerts_resolved": alerts_resolved,
            "total_incidents": len(incidents),
            "response_actions_count": responses_count,
        },
        "severity_distribution": severity_dist,
        "protocol_breakdown": rows_to_dicts(proto_rows),
        "category_breakdown": rows_to_dicts(cat_rows),
        "top_threat_sources": rows_to_dicts(top_src),
        "incident_history": incidents,
        "recommendations": build_recommendations(conn),
    }


def generate_csv_report(conn: sqlite3.Connection) -> str:
    """Export threats joined with event metadata as RFC 4180 CSV."""
    rows = conn.execute(
        """
        SELECT
            e.id AS event_id,
            e.timestamp,
            e.source_ip,
            e.dest_ip,
            e.source_port,
            e.dest_port,
            e.protocol,
            e.event_type,
            e.packet_count,
            e.bytes_transferred,
            e.duration_ms,
            e.failed_attempts,
            e.risk_level,
            e.detection_status,
            e.anomaly_score,
            e.confidence,
            CASE WHEN e.is_demo = 1 THEN 'DEMO DATA' ELSE 'LIVE' END AS data_origin,
            e.explanation
        FROM network_events e
        ORDER BY e.timestamp DESC
        """
    ).fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Event ID", "Timestamp (UTC)", "Source IP", "Destination IP",
        "Source Port", "Destination Port", "Protocol", "Event Type",
        "Packet Count", "Bytes Transferred", "Duration (ms)", "Failed Attempts",
        "Risk Level", "Detection Status", "ML Anomaly Score", "Confidence (%)",
        "Data Label", "AI Explanation",
    ])
    for r in rows:
        writer.writerow([
            r["event_id"], r["timestamp"], r["source_ip"], r["dest_ip"],
            r["source_port"], r["dest_port"], r["protocol"], r["event_type"],
            r["packet_count"], r["bytes_transferred"], r["duration_ms"], r["failed_attempts"],
            r["risk_level"], r["detection_status"], r["anomaly_score"], r["confidence"],
            r["data_origin"], r["explanation"],
        ])
    return output.getvalue()


def generate_pdf_report(conn: sqlite3.Connection) -> bytes:
    """Generate a professionally styled executive PDF report using ReportLab."""
    summary = build_report_summary(conn)
    buffer = io.BytesIO()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.55 * inch,
        leftMargin=0.55 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.55 * inch,
        title="Vyroxis Cybersecurity Threat Report",
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0A1222")
    accent_blue = colors.HexColor("#0284C7")
    accent_green = colors.HexColor("#059669")
    slate_bg = colors.HexColor("#F1F5F9")
    border_col = colors.HexColor("#CBD5E1")
    text_dark = colors.HexColor("#0F172A")
    text_muted = colors.HexColor("#475569")

    title_style = ParagraphStyle(
        "DocTitle", parent=styles["Heading1"],
        fontSize=20, textColor=navy, spaceAfter=4, fontName="Helvetica-Bold"
    )
    sub_style = ParagraphStyle(
        "DocSub", parent=styles["Normal"],
        fontSize=9, textColor=text_muted, spaceAfter=12
    )
    h2_style = ParagraphStyle(
        "SectionH2", parent=styles["Heading2"],
        fontSize=12, textColor=accent_blue, spaceBefore=14, spaceAfter=6, fontName="Helvetica-Bold"
    )
    body_style = ParagraphStyle(
        "Body", parent=styles["Normal"], fontSize=8.5, leading=12, textColor=text_dark
    )

    story = []
    story.append(Paragraph("VYROXIS Security Operations Report", title_style))
    story.append(Paragraph(
        f"AI-Powered Autonomous Cyber Threat Detection and Response System  |  <i>\"See the Threat. Predict the Attack. Defend the Future.\"</i><br/>Generated: {summary['generated_at']}  |  <b>Note: {summary['data_label']}</b>",
        sub_style,
    ))
    story.append(HRFlowable(width="100%", thickness=1.5, color=accent_blue, spaceAfter=10))

    # Executive Summary KPI table
    ov = summary["overview"]
    story.append(Paragraph("1. Executive Network &amp; Threat Summary", h2_style))
    kpi_data = [
        ["Devices Monitored", "Total Network Events", "Safe / Suspicious", "Detected Threats"],
        [
            f"{ov['devices_monitored']:,}",
            f"{ov['total_events']:,}",
            f"{ov['safe_events']:,} / {ov['suspicious_events']:,}",
            f"{ov['total_threats']:,}",
        ],
        ["Open / Resolved Alerts", "Simulated Blocked Hits", "Total Volume (MB)", "Response Actions Logged"],
        [
            f"{ov['alerts_open']} / {ov['alerts_resolved']}",
            f"{ov['blocked_simulated']:,}",
            f"{ov['total_bytes_transferred'] / (1024 * 1024):.2f}",
            f"{ov['response_actions_count']:,}",
        ],
    ]
    kpi_table = Table(kpi_data, colWidths=[1.82 * inch] * 4)
    kpi_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), navy),
        ("BACKGROUND", (0, 2), (-1, 2), navy),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("TEXTCOLOR", (0, 2), (-1, 2), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME", (0, 2), (-1, 2), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 8),
        ("FONTSIZE", (0, 2), (-1, 2), 8),
        ("BACKGROUND", (0, 1), (-1, 1), slate_bg),
        ("BACKGROUND", (0, 3), (-1, 3), slate_bg),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ("FONTNAME", (0, 3), (-1, 3), "Helvetica-Bold"),
        ("FONTSIZE", (0, 1), (-1, 1), 13),
        ("FONTSIZE", (0, 3), (-1, 3), 13),
        ("TEXTCOLOR", (0, 1), (-1, 1), text_dark),
        ("TEXTCOLOR", (0, 3), (-1, 3), accent_green),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ("GRID", (0, 0), (-1, -1), 0.5, border_col),
    ]))
    story.append(kpi_table)

    # Threat Severity Distribution
    story.append(Paragraph("2. Threat Severity Distribution", h2_style))
    sev = summary["severity_distribution"]
    total_t = max(ov["total_threats"], 1)
    sev_rows = [["Severity Level", "Count", "Share (%)"]]
    for level in ("Critical", "High", "Medium", "Low"):
        cnt = sev.get(level, 0)
        sev_rows.append([level, str(cnt), f"{(cnt / total_t) * 100:.1f}%"])
    sev_table = Table(sev_rows, colWidths=[2.4 * inch, 2.4 * inch, 2.48 * inch])
    sev_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), accent_blue),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ALIGN", (1, 0), (-1, -1), "CENTER"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, slate_bg]),
        ("GRID", (0, 0), (-1, -1), 0.5, border_col),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(sev_table)

    # Incident History
    story.append(Paragraph("3. Recent Incident History (Top 15)", h2_style))
    inc_rows = [["ID", "Title", "Severity", "Status", "Source IP", "Timestamp"]]
    for inc in summary["incident_history"][:15]:
        inc_rows.append([
            f"INC-{inc['id']}",
            (inc["title"] or "")[:36],
            inc["severity"],
            inc["status"],
            inc["source_ip"] or "-",
            (inc["created_at"] or "")[:16].replace("T", " "),
        ])
    if len(inc_rows) == 1:
        inc_rows.append(["-", "No incidents recorded yet", "-", "-", "-", "-"])
    inc_table = Table(inc_rows, colWidths=[0.65 * inch, 2.45 * inch, 0.78 * inch, 0.9 * inch, 1.15 * inch, 1.35 * inch])
    inc_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), navy),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, slate_bg]),
        ("GRID", (0, 0), (-1, -1), 0.4, border_col),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(inc_table)

    # Recommendations
    story.append(Paragraph("4. Recommended Security Improvements", h2_style))
    for rec in summary["recommendations"]:
        story.append(Paragraph(
            f"<b>[{rec['priority']}] {rec['title']}:</b> {rec['detail']}",
            body_style,
        ))
        story.append(Spacer(1, 5))

    doc.build(story)
    return buffer.getvalue()
