"""Database initialization and realistic seed data generator for Vyroxis.

Usage:
    python database/init_db.py
    python database/init_db.py --reset
"""

import argparse
from datetime import datetime, timedelta, timezone
from pathlib import Path
import random
import sqlite3
import sys

BASE_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = str(BASE_DIR / "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.config import DATABASE_PATH, SCHEMA_PATH  # noqa: E402
from app.services.event_pipeline import ingest_event  # noqa: E402
from app.services.network_monitor import generate_synthetic_event  # noqa: E402
from app.utils.auth import hash_password  # noqa: E402

DEFAULT_SETTINGS = [
    ("detection_sensitivity", "0.0", "Isolation Forest decision threshold offset (-0.10 strict to +0.10 sensitive)"),
    ("demo_interval_seconds", "2.5", "Interval between simulated DEMO DATA network events"),
    ("auto_incident_high", "true", "Automatically escalate High severity threats into Incidents"),
    ("demo_mode_enabled", "true", "Use synthetic DEMO DATA when passive Scapy monitoring is unavailable"),
    ("organization_name", "Vyroxis SOC Lab", "Displayed organization name in dashboard and PDF reports"),
    ("scapy_interface", "auto", "Preferred interface for read-only authorized Scapy capture"),
    ("alert_min_severity", "Low", "Minimum alert severity for notification highlights (Low, Medium, High, Critical)"),
    ("critical_alert_banner", "true", "Show prominent visual indicator for unresolved Critical alerts"),
    ("monitoring_mode", "demo", "Active telemetry mode: 'demo' or 'authorized'"),
]


def init_schema(conn: sqlite3.Connection) -> None:
    schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
    conn.executescript(schema_sql)
    conn.commit()


def seed_users(conn: sqlite3.Connection) -> None:
    users = [
        ("admin", "admin@vyroxis.local", "Alex Mercer (Lead Admin)", hash_password("Admin@12345"), "admin"),
        ("analyst", "analyst@vyroxis.local", "Priya Nair (SOC Analyst)", hash_password("Analyst@123"), "analyst"),
    ]
    for username, email, full_name, pw_hash, role in users:
        conn.execute(
            """
            INSERT OR IGNORE INTO users (username, email, full_name, password_hash, role)
            VALUES (?, ?, ?, ?, ?)
            """,
            (username, email, full_name, pw_hash, role),
        )
    conn.commit()


def seed_settings(conn: sqlite3.Connection) -> None:
    for key, val, desc in DEFAULT_SETTINGS:
        conn.execute(
            """
            INSERT OR IGNORE INTO system_settings (key, value, description)
            VALUES (?, ?, ?)
            """,
            (key, val, desc),
        )
    conn.commit()


def seed_events_and_responses(conn: sqlite3.Connection, count: int = 80, seed: int = 2026) -> None:
    existing = conn.execute("SELECT COUNT(*) FROM network_events").fetchone()[0]
    if existing > 0:
        print(f"Database already has {existing} network events; skipping event seeding.")
        return

    rng = random.Random(seed)
    random.seed(seed)
    now = datetime.now(timezone.utc)

    # Distribute a realistic mix of normal and threat events over the past 24 hours
    scenarios = (
        ["normal"] * 48
        + ["brute_force"] * 9
        + ["port_scan"] * 7
        + ["traffic_spike"] * 6
        + ["exfiltration"] * 5
        + ["c2_beacon"] * 5
    )
    rng.shuffle(scenarios)
    scenarios = scenarios[:count]

    # Pre-seed one historical simulated IP block for a realistic SOC look
    admin_row = conn.execute("SELECT id FROM users WHERE username = 'admin'").fetchone()
    admin_id = int(admin_row[0]) if admin_row else None

    for idx, sc in enumerate(scenarios):
        # Spread timestamps smoothly from -23h to -2m so real-time charts look populated
        minutes_ago = int(((count - idx) / count) * 23 * 60) + rng.randint(0, 8)
        ts = (now - timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")
        raw = generate_synthetic_event(scenario=sc)
        ingest_event(conn, raw, is_demo=True, timestamp=ts, commit=False)

    # Add two realistic simulated defensive response actions on the earliest incidents
    incidents = conn.execute("SELECT id, threat_id, source_ip FROM incidents ORDER BY id ASC LIMIT 2").fetchall()
    for i, inc in enumerate(incidents):
        action_time = (now - timedelta(minutes=45 - i * 18)).strftime("%Y-%m-%dT%H:%M:%SZ")
        if i == 0:
            conn.execute(
                """
                INSERT INTO response_actions (
                    incident_id, threat_id, action_type, target_ip, description,
                    status, approved_by, is_demo, is_simulated, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
                """,
                (
                    inc["id"], inc["threat_id"], "Simulate IP Block", inc["source_ip"],
                    f"Simulated firewall drop rule added for {inc['source_ip']} (DEMO MODE).",
                    "Simulated", admin_id, "Approved during baseline SOC triage simulation.", action_time,
                ),
            )
            conn.execute(
                "UPDATE incidents SET status = 'Contained', investigation_notes = ?, assigned_to = ?, updated_at = ? WHERE id = ?",
                ("Source IP matched repeated anomaly signature. Simulated block applied.", admin_id, action_time, inc["id"]),
            )
        else:
            conn.execute(
                """
                INSERT INTO response_actions (
                    incident_id, threat_id, action_type, target_ip, description,
                    status, approved_by, is_demo, is_simulated, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
                """,
                (
                    inc["id"], inc["threat_id"], "Rate Limit Source", inc["source_ip"],
                    f"Simulated ingress rate limit applied to {inc['source_ip']} (DEMO MODE).",
                    "Approved", admin_id, "Throttled pending packet review.", action_time,
                ),
            )
            conn.execute(
                "UPDATE incidents SET status = 'Investigating', assigned_to = ?, updated_at = ? WHERE id = ?",
                (admin_id, action_time, inc["id"]),
            )

    # Mark a few older alerts as Resolved / Acknowledged for realistic workflow variety
    old_alerts = conn.execute("SELECT id FROM alerts ORDER BY id ASC LIMIT 6").fetchall()
    for j, al in enumerate(old_alerts):
        if j < 3:
            conn.execute(
                "UPDATE alerts SET status = 'Resolved', resolved_at = ?, resolved_by = ? WHERE id = ?",
                ((now - timedelta(minutes=120 - j * 15)).strftime("%Y-%m-%dT%H:%M:%SZ"), admin_id, al["id"]),
            )
        else:
            conn.execute("UPDATE alerts SET status = 'Acknowledged' WHERE id = ?", (al["id"],))

    conn.commit()
    print(f"Seeded {count} ML-analyzed DEMO DATA events with alerts, incidents, and simulated responses.")


def initialize_database(db_path: Path = DATABASE_PATH, reset: bool = False) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if reset and db_path.exists():
        # Clean tables while preserving file handles safely
        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = OFF;")
        for tbl in ("response_actions", "incidents", "alerts", "threats", "network_events"):
            conn.execute(f"DROP TABLE IF EXISTS {tbl};")
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.commit()
        conn.close()

    conn = sqlite3.connect(str(db_path), timeout=20.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    try:
        init_schema(conn)
        seed_users(conn)
        seed_settings(conn)
        seed_events_and_responses(conn, count=80)
    finally:
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Initialize Vyroxis SQLite database.")
    parser.add_argument("--reset", action="store_true", help="Drop event/threat/alert/incident tables and re-seed demo data.")
    args = parser.parse_args()
    initialize_database(reset=args.reset)
    print(f"Database ready at {DATABASE_PATH}")
