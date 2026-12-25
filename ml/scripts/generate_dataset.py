"""Generate a realistic synthetic network traffic metadata dataset for ML training and evaluation.

Clearly marked as synthetic / DEMO DATA suitable for academic cybersecurity demonstrations.
"""

from pathlib import Path
import random
from datetime import datetime, timedelta, timezone
import numpy as np
import pandas as pd

OUTPUT_PATH = Path(__file__).resolve().parent.parent / "data" / "network_traffic_sample.csv"

COMMON_PORTS = [80, 443, 53, 22, 25, 123, 5432, 3306, 8080, 587]
SUSPICIOUS_PORTS = [4444, 6667, 31337, 1337, 9001, 5555, 8444, 2323, 23]
PROTOCOLS = ["TCP", "UDP", "HTTPS", "HTTP", "SSH", "DNS", "ICMP"]

INTERNAL_IPS = [f"10.0.{subnet}.{host}" for subnet in (1, 2, 10) for host in range(10, 60)]
EXTERNAL_SAFE_IPS = [
    "142.250.190.78", "104.21.45.12", "13.107.42.14", "151.101.65.121",
    "52.94.236.248", "172.217.16.142", "8.8.8.8", "1.1.1.1",
    "34.120.208.123", "54.239.28.85", "18.203.10.22", "199.232.69.194",
]
EXTERNAL_SUSP_IPS = [
    "185.220.101.34", "45.155.205.233", "194.26.135.88", "91.240.118.172",
    "198.51.100.47", "203.0.113.99", "192.0.2.154", "176.111.174.132",
    "89.248.165.18", "103.149.86.211", "45.95.147.204", "162.142.125.19",
]


def _make_normal_row(rng: np.random.Generator, ts: datetime) -> dict:
    profile = rng.choice(["web", "dns", "ssh_normal", "api", "ntp"], p=[0.44, 0.22, 0.08, 0.20, 0.06])
    if profile == "web":
        proto = str(rng.choice(["HTTPS", "HTTP"], p=[0.82, 0.18]))
        dest_port = 443 if proto == "HTTPS" else 80
        packets = int(np.clip(rng.normal(24, 10), 4, 80))
        bytes_tx = int(np.clip(rng.normal(14500, 6500), 900, 48000))
        duration = float(np.clip(rng.normal(420, 210), 30, 1800))
        failed = 0
        flags = "ACK"
        event_type = "Web Traffic"
    elif profile == "dns":
        proto = "DNS"
        dest_port = 53
        packets = int(np.clip(rng.normal(3, 1.2), 1, 10))
        bytes_tx = int(np.clip(rng.normal(420, 180), 90, 1400))
        duration = float(np.clip(rng.normal(35, 18), 5, 180))
        failed = 0
        flags = "UDP"
        event_type = "DNS Query"
    elif profile == "ssh_normal":
        proto = "SSH"
        dest_port = 22
        packets = int(np.clip(rng.normal(18, 8), 5, 55))
        bytes_tx = int(np.clip(rng.normal(6400, 2800), 1200, 22000))
        duration = float(np.clip(rng.normal(650, 320), 100, 2200))
        failed = int(rng.choice([0, 1], p=[0.9, 0.1]))
        flags = "PSH-ACK"
        event_type = "Authenticated SSH"
    elif profile == "api":
        proto = "HTTPS"
        dest_port = int(rng.choice([443, 8080, 5432]))
        packets = int(np.clip(rng.normal(30, 12), 6, 90))
        bytes_tx = int(np.clip(rng.normal(21000, 8500), 1500, 60000))
        duration = float(np.clip(rng.normal(260, 130), 20, 1200))
        failed = 0
        flags = "ACK"
        event_type = "API Request"
    else:
        proto = "UDP"
        dest_port = 123
        packets = int(np.clip(rng.normal(2, 0.7), 1, 6))
        bytes_tx = int(np.clip(rng.normal(180, 60), 76, 512))
        duration = float(np.clip(rng.normal(20, 10), 4, 100))
        failed = 0
        flags = "UDP"
        event_type = "NTP Sync"

    src_ip = str(rng.choice(INTERNAL_IPS))
    dst_ip = str(rng.choice(EXTERNAL_SAFE_IPS + INTERNAL_IPS[:15]))
    return {
        "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_ip": src_ip,
        "dest_ip": dst_ip,
        "source_port": int(rng.integers(32768, 65000)),
        "dest_port": dest_port,
        "protocol": proto,
        "event_type": event_type,
        "packet_count": packets,
        "bytes_transferred": bytes_tx,
        "duration_ms": round(duration, 2),
        "failed_attempts": failed,
        "flags": flags,
        "bytes_per_packet": round(bytes_tx / max(packets, 1), 2),
        "packets_per_sec": round(packets / max(duration / 1000.0, 0.01), 2),
        "is_unusual_port": int(dest_port not in COMMON_PORTS),
        "label": 0,
        "attack_category": "Normal",
    }


def _make_anomaly_row(rng: np.random.Generator, ts: datetime) -> dict:
    category = str(
        rng.choice(
            ["brute_force", "port_scan", "traffic_spike", "exfiltration", "c2_beacon"],
            p=[0.26, 0.22, 0.22, 0.16, 0.14],
        )
    )
    src_ip = str(rng.choice(EXTERNAL_SUSP_IPS))
    dst_ip = str(rng.choice(INTERNAL_IPS))

    if category == "brute_force":
        proto = str(rng.choice(["SSH", "TCP", "HTTPS"], p=[0.6, 0.2, 0.2]))
        dest_port = 22 if proto == "SSH" else int(rng.choice([3389, 443, 21]))
        packets = int(rng.integers(90, 420))
        bytes_tx = int(rng.integers(14000, 95000))
        duration = float(rng.uniform(400, 2800))
        failed = int(rng.integers(9, 48))
        flags = "SYN-ACK"
        event_type = "Brute Force Attempt"
    elif category == "port_scan":
        proto = str(rng.choice(["TCP", "ICMP"], p=[0.85, 0.15]))
        dest_port = int(rng.choice([23, 445, 135, 3389, 8444, 5555, 1433, 6379]))
        packets = int(rng.integers(180, 950))
        bytes_tx = int(rng.integers(7500, 45000))
        duration = float(rng.uniform(60, 600))
        failed = int(rng.integers(4, 22))
        flags = "SYN"
        event_type = "Port Scan Reconnaissance"
    elif category == "traffic_spike":
        proto = str(rng.choice(["UDP", "TCP", "HTTP", "ICMP"], p=[0.4, 0.3, 0.2, 0.1]))
        dest_port = int(rng.choice([80, 443, 53]))
        packets = int(rng.integers(1200, 8500))
        bytes_tx = int(rng.integers(450000, 3800000))
        duration = float(rng.uniform(120, 1400))
        failed = int(rng.integers(0, 8))
        flags = "SYN-FLOOD" if proto == "TCP" else "UDP"
        event_type = "Traffic Spike / Flood"
    elif category == "exfiltration":
        # Outbound from compromised internal host to suspicious external IP
        src_ip = str(rng.choice(INTERNAL_IPS))
        dst_ip = str(rng.choice(EXTERNAL_SUSP_IPS))
        proto = str(rng.choice(["HTTPS", "TCP", "DNS"], p=[0.5, 0.35, 0.15]))
        dest_port = int(rng.choice([4444, 8444, 9001, 443, 53]))
        packets = int(rng.integers(550, 3200))
        bytes_tx = int(rng.integers(900000, 6500000))
        duration = float(rng.uniform(1800, 12000))
        failed = int(rng.integers(0, 3))
        flags = "PSH-ACK"
        event_type = "Suspicious Data Exfiltration"
    else:  # c2_beacon
        src_ip = str(rng.choice(INTERNAL_IPS))
        dst_ip = str(rng.choice(EXTERNAL_SUSP_IPS))
        proto = "TCP"
        dest_port = int(rng.choice(SUSPICIOUS_PORTS))
        packets = int(rng.integers(60, 260))
        bytes_tx = int(rng.integers(4500, 36000))
        duration = float(rng.uniform(1500, 9000))
        failed = int(rng.integers(2, 14))
        flags = "SYN-RST"
        event_type = "Suspicious C2 Connection"

    return {
        "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_ip": src_ip,
        "dest_ip": dst_ip,
        "source_port": int(rng.integers(1024, 65000)),
        "dest_port": dest_port,
        "protocol": proto,
        "event_type": event_type,
        "packet_count": packets,
        "bytes_transferred": bytes_tx,
        "duration_ms": round(duration, 2),
        "failed_attempts": failed,
        "flags": flags,
        "bytes_per_packet": round(bytes_tx / max(packets, 1), 2),
        "packets_per_sec": round(packets / max(duration / 1000.0, 0.01), 2),
        "is_unusual_port": int(dest_port not in COMMON_PORTS),
        "label": 1,
        "attack_category": category,
    }


def generate_dataset(total_rows: int = 2500, anomaly_ratio: float = 0.14, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    random.seed(seed)
    base_time = datetime.now(timezone.utc) - timedelta(days=3)

    rows = []
    for i in range(total_rows):
        ts = base_time + timedelta(seconds=int(i * (3 * 86400 / total_rows)))
        if rng.random() < anomaly_ratio:
            rows.append(_make_anomaly_row(rng, ts))
        else:
            rows.append(_make_normal_row(rng, ts))

    df = pd.DataFrame(rows)
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUTPUT_PATH, index=False)
    print(f"Generated {len(df)} synthetic records ({df['label'].sum()} anomalies) -> {OUTPUT_PATH}")
    return df


if __name__ == "__main__":
    generate_dataset()
