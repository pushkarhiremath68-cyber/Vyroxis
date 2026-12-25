"""Input validation helpers for Vyroxis REST API."""

import ipaddress
import math
from typing import Any

VALID_PROTOCOLS = {"TCP", "UDP", "HTTP", "HTTPS", "SSH", "DNS", "ICMP", "TLS", "FTP", "SMTP"}
VALID_RISK_LEVELS = {"Low", "Medium", "High", "Critical"}
VALID_ALERT_STATUSES = {"Open", "Investigated", "Acknowledged", "Resolved"}
VALID_INCIDENT_STATUSES = {"Open", "Investigating", "Contained", "Resolved"}
VALID_ACTION_TYPES = {
    "Simulate IP Block",
    "Rate Limit Source",
    "Isolate Host (Simulated)",
    "Flag for Deep Packet Review",
    "Increase Logging Verbosity",
    "Unblock IP (Simulated)",
}


def is_valid_ip(value: Any) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        ipaddress.ip_address(value.strip())
        return True
    except ValueError:
        return False


def parse_positive_int(value: Any, name: str, min_val: int = 0, max_val: int = 100_000_000) -> int:
    try:
        num = int(value)
    except (TypeError, ValueError):
        raise ValueError(f"{name} must be an integer")
    if num < min_val or num > max_val:
        raise ValueError(f"{name} must be between {min_val} and {max_val}")
    return num


def parse_float(value: Any, name: str, min_val: float = 0.0, max_val: float = 1_000_000.0) -> float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{name} must be a number")
    if not math.isfinite(num) or num < min_val or num > max_val:
        raise ValueError(f"{name} must be a finite number between {min_val} and {max_val}")
    return num


def validate_event_payload(data: dict) -> tuple[dict, str | None]:
    if not isinstance(data, dict):
        return {}, "Request body must be a JSON object"
    src_ip = str(data.get("source_ip", "")).strip()
    dst_ip = str(data.get("dest_ip", "")).strip()
    if not is_valid_ip(src_ip):
        return {}, "Invalid source_ip format (expected IPv4 or IPv6 address)"
    if not is_valid_ip(dst_ip):
        return {}, "Invalid dest_ip format (expected IPv4 or IPv6 address)"

    protocol = str(data.get("protocol", "HTTPS")).strip().upper()
    if protocol not in VALID_PROTOCOLS:
        return {}, f"protocol must be one of: {', '.join(sorted(VALID_PROTOCOLS))}"

    try:
        src_port = parse_positive_int(data.get("source_port", 51420), "source_port", 0, 65535)
        dst_port = parse_positive_int(data.get("dest_port", 443), "dest_port", 0, 65535)
        packet_count = parse_positive_int(data.get("packet_count", 25), "packet_count", 1, 10_000_000)
        bytes_transferred = parse_positive_int(data.get("bytes_transferred", 12000), "bytes_transferred", 0, 10_000_000_000)
        duration_ms = parse_float(data.get("duration_ms", 250.0), "duration_ms", 1.0, 3_600_000.0)
        failed_attempts = parse_positive_int(data.get("failed_attempts", 0), "failed_attempts", 0, 100_000)
    except ValueError as exc:
        return {}, str(exc)

    event_type = str(data.get("event_type", "Manual Inspection")).strip()[:80] or "Manual Inspection"
    flags = str(data.get("flags", "ACK")).strip()[:24] or "ACK"

    return {
        "source_ip": src_ip,
        "dest_ip": dst_ip,
        "source_port": src_port,
        "dest_port": dst_port,
        "protocol": protocol,
        "event_type": event_type,
        "packet_count": packet_count,
        "bytes_transferred": bytes_transferred,
        "duration_ms": duration_ms,
        "failed_attempts": failed_attempts,
        "flags": flags,
    }, None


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
