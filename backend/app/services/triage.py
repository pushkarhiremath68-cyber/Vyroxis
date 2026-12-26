"""Deterministic rule-assisted auto-triage layered on top of Isolation Forest anomaly scores.

Isolation Forest alone is unsupervised and cannot guarantee 100% accuracy on arbitrary logs.
This module pairs ML anomaly output with conservative, auditable rules:
  - High-confidence attack signatures from external sources -> Auto-Blocked (Simulated)
  - Strictly low-risk, minor deviations on common ports -> Auto-Resolved
  - Ambiguous events (e.g., large internal uploads, moderate failed logins) -> Open (Needs Review)
All automated decisions are reversible by an operator in one click.
"""

import ipaddress

AUTH_PORTS = {21, 22, 23, 25, 110, 143, 389, 445, 587, 3389, 5432, 3306}
HIGH_RISK_PORTS = {4444, 4445, 1337, 31337, 6667, 5555, 12345, 2323, 9001}
COMMON_PORTS = {80, 443, 53, 22, 25, 123, 5432, 3306, 8080, 587}

_INTERNAL_NETS = (
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("::1/128"),
)

_SEV_RANK = {"Low": 0, "Medium": 1, "High": 2, "Critical": 3}


def is_internal_ip(ip_str: str) -> bool:
    """Return True only for RFC-1918 / loopback / ULA internal addresses (excludes RFC-5737 test nets)."""
    try:
        addr = ipaddress.ip_address(str(ip_str or "").strip())
        return any(addr in net for net in _INTERNAL_NETS)
    except ValueError:
        return False


def _max_severity(a: str, b: str) -> str:
    return a if _SEV_RANK.get(a, 0) >= _SEV_RANK.get(b, 0) else b


def _fmt_bytes(bts: float) -> str:
    if bts >= 1_000_000:
        return f"{bts / 1_000_000:.1f} MB"
    if bts >= 1_000:
        return f"{bts / 1_000:.1f} KB"
    return f"{int(bts)} B"


def classify_and_triage(row: dict, derived: dict, base_severity: str) -> dict:
    """Classify an ML-flagged alert, calibrate severity, and compute a conservative triage decision."""
    source_ip = str(row.get("source_ip", ""))
    dest_ip = str(row.get("dest_ip", ""))
    protocol = str(row.get("protocol", "TCP")).upper()
    port = int(row.get("dest_port", 443))
    packets = float(derived.get("packet_count", row.get("packet_count", 1)))
    bts = float(derived.get("bytes_transferred", row.get("bytes_transferred", 0)))
    pps = float(derived.get("packets_per_sec", 0.0))
    fails = int(derived.get("failed_attempts", row.get("failed_attempts", 0)))

    src_internal = is_internal_ip(source_ip)
    dst_internal = is_internal_ip(dest_ip) if dest_ip else False
    is_auth_port = port in AUTH_PORTS
    is_high_risk_port = port in HIGH_RISK_PORTS
    is_common_port = port in COMMON_PORTS

    severity = base_severity

    # 1. Known high-risk / backdoor port combined with suspicious activity
    if is_high_risk_port and (fails >= 5 or pps >= 500 or packets >= 100):
        severity = _max_severity(severity, "Critical")
        if not src_internal:
            return {
                "category": "Suspicious Backdoor / C2 Port",
                "rule_triggered": True,
                "severity": severity,
                "triage_decision": "auto_block_simulated",
                "triage_confidence": "High",
                "recommended_action": "block_ip_simulated",
                "recommended_label": "Auto-Blocked (Simulated)",
                "triage_reason": (
                    f"External IP hit high-risk port {port} with {fails} failed attempt(s) "
                    f"and {pps:,.0f} pkt/sec burst — matches reverse-shell / C2 signature."
                ),
            }
        return {
            "category": "Suspicious Backdoor / C2 Port",
            "rule_triggered": True,
            "severity": severity,
            "triage_decision": "needs_review",
            "triage_confidence": "Medium",
            "recommended_action": "block_ip_simulated",
            "recommended_label": "Review & Block (Simulated)",
            "triage_reason": (
                f"Internal host {source_ip} used high-risk port {port} with {pps:,.0f} pkt/sec. "
                "Verify the machine before blocking so internal services aren't disrupted."
            ),
        }

    # 2. Clear brute-force login attack
    if (is_auth_port and fails >= 15) or fails >= 25:
        severity = _max_severity(severity, "Critical" if fails >= 30 else "High")
        if not src_internal:
            return {
                "category": "Brute Force Attack",
                "rule_triggered": True,
                "severity": severity,
                "triage_decision": "auto_block_simulated",
                "triage_confidence": "High",
                "recommended_action": "block_ip_simulated",
                "recommended_label": "Auto-Blocked (Simulated)",
                "triage_reason": (
                    f"{fails} failed {protocol} login attempts on port {port} from external IP "
                    "— clear brute-force password-guessing signature."
                ),
            }
        return {
            "category": "Brute Force Attack",
            "rule_triggered": True,
            "severity": severity,
            "triage_decision": "needs_review",
            "triage_confidence": "Medium",
            "recommended_action": "block_ip_simulated",
            "recommended_label": "Review & Block (Simulated)",
            "triage_reason": (
                f"Internal host {source_ip} recorded {fails} failed {protocol} attempts on port {port}. "
                "Could be a misconfigured script or compromised device — confirm before blocking."
            ),
        }

    # 3. Extreme packet flood (DDoS-like burst)
    if pps >= 5000 and packets >= 1000:
        severity = _max_severity(severity, "Critical" if pps >= 10000 else "High")
        if not src_internal:
            return {
                "category": "Traffic Flood (DDoS Pattern)",
                "rule_triggered": True,
                "severity": severity,
                "triage_decision": "auto_block_simulated",
                "triage_confidence": "High",
                "recommended_action": "block_ip_simulated",
                "recommended_label": "Auto-Blocked (Simulated)",
                "triage_reason": (
                    f"External {protocol} flood of {int(packets):,} packets ({pps:,.0f} pkt/sec) "
                    f"on port {port} — high-confidence denial-of-service burst."
                ),
            }
        return {
            "category": "Traffic Flood (DDoS Pattern)",
            "rule_triggered": True,
            "severity": severity,
            "triage_decision": "needs_review",
            "triage_confidence": "Medium",
            "recommended_action": "block_ip_simulated",
            "recommended_label": "Review & Block (Simulated)",
            "triage_reason": (
                f"Internal host sent {int(packets):,} packets ({pps:,.0f} pkt/sec). "
                "Confirm whether this is a load test or runaway service before blocking."
            ),
        }

    # 4. Large outbound data transfer (inherently ambiguous: backup vs exfiltration)
    if bts >= 1_000_000 and (not is_common_port or not dst_internal):
        severity = _max_severity(severity, "High" if not is_common_port else "Medium")
        return {
            "category": "Large Outbound Transfer",
            "rule_triggered": False,
            "severity": severity,
            "triage_decision": "needs_review",
            "triage_confidence": "Medium",
            "recommended_action": "block_ip_simulated",
            "recommended_label": "Check Before Blocking",
            "triage_reason": (
                f"{_fmt_bytes(bts)} transferred to port {port} ({'uncommon' if not is_common_port else 'standard'} port) "
                f"with {fails} failed login(s). This could be a legitimate backup or data exfiltration — requires human check."
            ),
        }

    # 5. Moderate failed logins (ambiguous: typo / lockout vs slow brute force)
    if fails >= 5:
        severity = _max_severity(severity, "Medium")
        return {
            "category": "Repeated Failed Logins",
            "rule_triggered": True,
            "severity": severity,
            "triage_decision": "needs_review",
            "triage_confidence": "Medium",
            "recommended_action": "block_ip_simulated",
            "recommended_label": "Check Source IP",
            "triage_reason": (
                f"{fails} failed {protocol} attempt(s) on port {port}. "
                "Moderate count — could be a mistyped password or early brute-force probing."
            ),
        }

    # 6. Other uncommon port activity (needs review because intent isn't clear from metadata)
    if not is_common_port:
        severity = _max_severity(severity, "Medium")
        return {
            "category": "Unusual Port Activity",
            "rule_triggered": False,
            "severity": severity,
            "triage_decision": "needs_review",
            "triage_confidence": "Low",
            "recommended_action": "resolve",
            "recommended_label": "Verify Port",
            "triage_reason": (
                f"Traffic used uncommon destination port {port} without brute-force or flood indicators. "
                "Check if an authorized app uses this port."
            ),
        }

    # 7. Strictly low-risk minor spike on common port -> safe to auto-resolve
    if (
        severity == "Low"
        and fails == 0
        and is_common_port
        and pps < 1000
        and packets < 200
        and bts < 500_000
    ):
        return {
            "category": "Minor Traffic Spike",
            "rule_triggered": False,
            "severity": "Low",
            "triage_decision": "auto_resolve",
            "triage_confidence": "Medium",
            "recommended_action": "resolve",
            "recommended_label": "Auto-Resolved (Low Risk)",
            "triage_reason": (
                f"Standard port {port} with 0 failed logins and modest volume "
                f"({int(packets):,} packets, {_fmt_bytes(bts)}). No attack signature matched."
            ),
        }

    return {
        "category": "Unusual Traffic Pattern",
        "rule_triggered": False,
        "severity": severity,
        "triage_decision": "needs_review",
        "triage_confidence": "Low",
        "recommended_action": "resolve",
        "recommended_label": "Review Traffic",
        "triage_reason": (
            "Isolation Forest flagged this event as statistically different from the rest of the file, "
            "but no definitive attack rule matched. Review before taking action."
        ),
    }
