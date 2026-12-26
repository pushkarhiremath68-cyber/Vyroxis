"""Strict CSV / JSON network log parser and validator for Vyroxis uploads."""

import csv
from datetime import datetime, timezone
import io
import ipaddress
import json
import math
from pathlib import Path
import re
from typing import Any

MAX_ROWS = 5000
VALID_PROTOCOLS = {"TCP", "UDP", "HTTP", "HTTPS", "SSH", "DNS", "ICMP", "TLS", "FTP", "SMTP"}
VALID_ALERT_ACTIONS = {"block_ip_simulated", "resolve", "false_positive", "reopen"}
VALID_SEVERITIES = {"Critical", "High", "Medium", "Low"}
VALID_STATUSES = {
    "Open",
    "Blocked (Simulated)",
    "Auto-Blocked (Simulated)",
    "Resolved",
    "Auto-Resolved",
    "False Positive",
}

REQUIRED_COLUMNS = {"timestamp", "source_ip"}
NUMERIC_DEFAULTS = {
    "dest_port": (443, 0, 65535),
    "packet_count": (1, 1, 10_000_000),
    "bytes_transferred": (0, 0, 10_000_000_000),
    "duration_ms": (100.0, 1.0, 86_400_000.0),
    "failed_attempts": (0, 0, 100_000),
}


def safe_filename(filename: str) -> str:
    """Strip directory traversal characters and clamp upload display name."""
    raw = str(filename or "").replace("\\", "/")
    base = Path(raw).name.strip()
    cleaned = re.sub(r"[^\w.\- ]+", "_", base)
    return (cleaned or "uploaded_logs")[:120]


def is_valid_ip(value: Any) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        ipaddress.ip_address(value.strip())
        return True
    except ValueError:
        return False


def parse_timestamp(value: Any) -> str:
    raw = str(value or "").strip()
    if not raw:
        raise ValueError("timestamp is required")
    # Support lowercase 'z' or uppercase 'Z' UTC suffixes and single-space separators
    normalized = raw[:-1] + "+00:00" if raw[-1] in ("Z", "z") else raw
    if " " in normalized and "T" not in normalized:
        normalized = normalized.replace(" ", "T", 1)
    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError:
        raise ValueError(f"invalid timestamp '{raw}' (use ISO-8601, e.g. 2026-12-25T10:15:00Z)")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_num(raw: Any, name: str, default: float, min_val: float, max_val: float, is_int: bool = False):
    if raw is None:
        return int(default) if is_int else float(default)
    if isinstance(raw, (dict, list)):
        raise ValueError(f"{name} must be numeric")
    if isinstance(raw, bool):
        raise ValueError(f"{name} must be numeric (got boolean '{raw}')")
    try:
        raw_str = str(raw).strip()
    except (ValueError, OverflowError):
        raise ValueError(f"{name} is out of numeric range")
    if raw_str == "":
        return int(default) if is_int else float(default)
    try:
        val = float(raw)
    except (TypeError, ValueError, OverflowError):
        raise ValueError(f"{name} must be numeric (got value too large or invalid)")
    if not math.isfinite(val):
        raise ValueError(f"{name} must be a finite number")
    if val < min_val or val > max_val:
        raise ValueError(f"{name} must be between {min_val} and {max_val}")
    return int(round(val)) if (is_int and val.is_integer()) else (int(val) if is_int else round(val, 2))


def validate_log_row(row: dict[str, Any], row_num: int) -> tuple[dict[str, Any] | None, str | None, str | None]:
    """Validate one row. Returns (clean_row, error_message, warning_message)."""
    if not isinstance(row, dict):
        return None, f"Row {row_num}: expected a JSON object", None

    warning = None
    if None in row and row[None]:
        extra_count = len(row[None]) if isinstance(row[None], list) else 1
        warning = f"Row {row_num}: ignored {extra_count} extra column(s) beyond the header."

    # Normalize keys to lowercase stripped strings
    norm = {str(k).strip().lower(): v for k, v in row.items() if k is not None}

    for col in REQUIRED_COLUMNS:
        raw_v = norm.get(col)
        if col not in norm or raw_v is None or isinstance(raw_v, (dict, list)):
            return None, f"Row {row_num}: missing or invalid required field '{col}'", warning
        try:
            if not str(raw_v).strip():
                return None, f"Row {row_num}: missing required field(s): {col}", warning
        except (ValueError, OverflowError):
            return None, f"Row {row_num}: invalid required field '{col}'", warning

    try:
        timestamp = parse_timestamp(norm.get("timestamp"))
    except (ValueError, OverflowError) as exc:
        return None, f"Row {row_num}: {exc}", warning

    try:
        source_ip = str(norm.get("source_ip", "")).strip()
    except (ValueError, OverflowError):
        return None, f"Row {row_num}: invalid source_ip", warning
    if not is_valid_ip(source_ip):
        return None, f"Row {row_num}: invalid source_ip '{source_ip[:64]}'", warning

    dest_raw_obj = norm.get("dest_ip", "")
    if isinstance(dest_raw_obj, (dict, list)):
        return None, f"Row {row_num}: invalid dest_ip", warning
    try:
        dest_ip_raw = str(dest_raw_obj or "").strip()
    except (ValueError, OverflowError):
        return None, f"Row {row_num}: invalid dest_ip", warning
    if dest_ip_raw and not is_valid_ip(dest_ip_raw):
        return None, f"Row {row_num}: invalid dest_ip '{dest_ip_raw[:64]}'", warning

    proto_raw_obj = norm.get("protocol", "TCP")
    if isinstance(proto_raw_obj, (dict, list)):
        return None, f"Row {row_num}: unsupported protocol", warning
    try:
        protocol = str(proto_raw_obj or "TCP").strip().upper()
    except (ValueError, OverflowError):
        return None, f"Row {row_num}: unsupported protocol", warning
    if protocol not in VALID_PROTOCOLS:
        return None, f"Row {row_num}: unsupported protocol '{protocol[:32]}'", warning

    try:
        dest_port = _parse_num(norm.get("dest_port"), "dest_port", *NUMERIC_DEFAULTS["dest_port"], is_int=True)
        packet_count = _parse_num(norm.get("packet_count"), "packet_count", *NUMERIC_DEFAULTS["packet_count"], is_int=True)
        bytes_transferred = _parse_num(norm.get("bytes_transferred"), "bytes_transferred", *NUMERIC_DEFAULTS["bytes_transferred"], is_int=True)
        duration_ms = _parse_num(norm.get("duration_ms"), "duration_ms", *NUMERIC_DEFAULTS["duration_ms"], is_int=False)
        failed_attempts = _parse_num(norm.get("failed_attempts"), "failed_attempts", *NUMERIC_DEFAULTS["failed_attempts"], is_int=True)
    except (ValueError, OverflowError) as exc:
        return None, f"Row {row_num}: {exc}", warning

    return {
        "timestamp": timestamp,
        "source_ip": source_ip,
        "dest_ip": dest_ip_raw or "",
        "protocol": protocol,
        "dest_port": dest_port,
        "packet_count": packet_count,
        "bytes_transferred": bytes_transferred,
        "duration_ms": duration_ms,
        "failed_attempts": failed_attempts,
    }, None, warning


def parse_uploaded_logs(filename: str, content_bytes: bytes) -> tuple[list[dict[str, Any]], list[str], str, int]:
    """Parse and validate CSV or JSON log bytes. Returns (valid_rows, messages, file_format, skipped_count)."""
    lower = (filename or "").lower()
    if lower.endswith(".csv"):
        fmt = "csv"
    elif lower.endswith(".json"):
        fmt = "json"
    else:
        raise ValueError("Unsupported file type. Please upload a .csv or .json file.")

    try:
        text = content_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("File must be valid UTF-8 text.")

    if not text.strip():
        raise ValueError("Uploaded file is empty.")

    raw_rows: list[Any]
    if fmt == "csv":
        try:
            reader = csv.DictReader(io.StringIO(text))
            if not reader.fieldnames:
                raise ValueError("CSV file is missing a header row.")
            normalized_headers = [h.strip().lower() for h in reader.fieldnames if h and h.strip()]
            seen: set[str] = set()
            dups: list[str] = []
            for h in normalized_headers:
                if h in seen and h not in dups:
                    dups.append(h)
                seen.add(h)
            if dups:
                raise ValueError(f"CSV header contains duplicate column(s): {', '.join(dups)}")
            missing_headers = REQUIRED_COLUMNS - set(normalized_headers)
            if missing_headers:
                raise ValueError(f"CSV header is missing required column(s): {', '.join(sorted(missing_headers))}")
            # Skip completely blank lines
            raw_rows = [
                r for r in reader
                if any(str(v or "").strip() for k, v in r.items() if k is not None)
            ]
        except csv.Error as exc:
            raise ValueError(f"Malformed CSV file (or field exceeds maximum allowed size): {exc}")
    else:
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON format: {exc.msg}")
        except RecursionError:
            raise ValueError("JSON file is nested too deeply to parse safely.")
        except (OverflowError, ValueError) as exc:
            raise ValueError(f"JSON file contains invalid or out-of-range numeric values: {exc}")
        if isinstance(parsed, dict) and isinstance(parsed.get("events"), list):
            raw_rows = parsed["events"]
        elif isinstance(parsed, list):
            raw_rows = parsed
        else:
            raise ValueError("JSON must be an array of event objects or an object with an 'events' array.")

    if len(raw_rows) == 0:
        raise ValueError("No log entries found in the uploaded file.")
    if len(raw_rows) > MAX_ROWS:
        raise ValueError(f"Too many rows ({len(raw_rows)}). Maximum allowed per upload is {MAX_ROWS}.")

    valid: list[dict[str, Any]] = []
    messages: list[str] = []
    skipped_count = 0
    for idx, row in enumerate(raw_rows, start=1):
        clean, err, warn = validate_log_row(row, idx)
        if err:
            skipped_count += 1
            if len(messages) < 25:
                messages.append(err)
            elif len(messages) == 25:
                messages.append("Additional validation messages omitted.")
        else:
            valid.append(clean)
            if warn:
                if len(messages) < 25:
                    messages.append(warn)
                elif len(messages) == 25:
                    messages.append("Additional validation messages omitted.")

    return valid, messages, fmt, skipped_count


def clamp_pagination(page_arg: Any, per_page_arg: Any, max_per_page: int = 100) -> tuple[int, int]:
    try:
        page = max(int(page_arg or 1), 1)
    except (TypeError, ValueError):
        page = 1
    try:
        per_page = min(max(int(per_page_arg or 15), 1), max_per_page)
    except (TypeError, ValueError):
        per_page = 15
    return page, per_page
