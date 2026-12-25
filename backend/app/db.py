"""SQLite database connection and helper utilities."""

import sqlite3
from pathlib import Path
from typing import Any
from flask import g, current_app


def get_connection(db_path: str | None = None) -> sqlite3.Connection:
    path = db_path or current_app.config["DATABASE_PATH"]
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=20.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        g.db = get_connection()
    return g.db


def close_db(e: Any = None) -> None:
    db = g.pop("db", None)
    if db is not None:
        db.close()


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict]:
    return [dict(r) for r in rows]


def row_to_dict(row: sqlite3.Row | None) -> dict | None:
    return dict(row) if row is not None else None


def get_setting(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM system_settings WHERE key = ?", (key,)).fetchone()
    return str(row["value"]) if row else default


def get_all_settings(conn: sqlite3.Connection) -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM system_settings").fetchall()
    return {r["key"]: r["value"] for r in rows}


def get_blocked_ips_set(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute(
        """
        SELECT target_ip, status
        FROM response_actions
        WHERE action_type = 'Simulate IP Block' AND target_ip IS NOT NULL
        ORDER BY id ASC
        """
    ).fetchall()
    blocked: set[str] = set()
    for r in rows:
        ip = r["target_ip"]
        if r["status"] in ("Simulated", "Executed", "Approved"):
            blocked.add(ip)
        elif r["status"] == "Reverted":
            blocked.discard(ip)
    return blocked
