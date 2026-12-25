"""Demo Mode traffic simulator and safe read-only Scapy monitoring status checker.

Safety guarantee:
- Demo Mode generates purely synthetic metadata clearly tagged as DEMO DATA.
- Scapy check is strictly read-only and never sends packets, modifies interfaces,
  or executes destructive firewall/network actions.
"""

from datetime import datetime, timezone
import os
import random
import threading
import time
from app.db import get_connection, get_setting
from app.services.event_pipeline import ingest_event

INTERNAL_IPS = [
    "10.0.1.14", "10.0.1.22", "10.0.1.35", "10.0.1.48",
    "10.0.2.11", "10.0.2.27", "10.0.2.41", "10.0.10.15",
    "10.0.10.29", "10.0.10.52",
]
SAFE_EXTERNAL_IPS = [
    "142.250.190.78", "104.21.45.12", "13.107.42.14", "151.101.65.121",
    "52.94.236.248", "8.8.8.8", "1.1.1.1", "34.120.208.123", "54.239.28.85",
]
SUSPICIOUS_EXTERNAL_IPS = [
    "185.220.101.34", "45.155.205.233", "194.26.135.88", "91.240.118.172",
    "198.51.100.47", "203.0.113.99", "192.0.2.154", "176.111.174.132",
    "89.248.165.18", "45.95.147.204",
]


def generate_synthetic_event(scenario: str | None = None) -> dict:
    """Create a single realistic network event metadata payload."""
    if scenario is None:
        scenario = random.choices(
            ["normal", "brute_force", "port_scan", "traffic_spike", "exfiltration", "c2_beacon"],
            weights=[58, 12, 9, 8, 7, 6],
            k=1,
        )[0]

    if scenario == "normal":
        sub = random.choices(["https", "dns", "ssh", "api", "http"], weights=[38, 22, 10, 18, 12], k=1)[0]
        src = random.choice(INTERNAL_IPS)
        dst = random.choice(SAFE_EXTERNAL_IPS)
        if sub == "https":
            return {
                "source_ip": src, "dest_ip": dst,
                "source_port": random.randint(40000, 64000), "dest_port": 443,
                "protocol": "HTTPS", "event_type": "Encrypted Web Session",
                "packet_count": random.randint(10, 46), "bytes_transferred": random.randint(4200, 28000),
                "duration_ms": round(random.uniform(120, 780), 1), "failed_attempts": 0, "flags": "ACK",
            }
        if sub == "dns":
            return {
                "source_ip": src, "dest_ip": random.choice(["8.8.8.8", "1.1.1.1"]),
                "source_port": random.randint(42000, 64000), "dest_port": 53,
                "protocol": "DNS", "event_type": "DNS Resolution",
                "packet_count": random.randint(2, 6), "bytes_transferred": random.randint(180, 780),
                "duration_ms": round(random.uniform(12, 75), 1), "failed_attempts": 0, "flags": "UDP",
            }
        if sub == "ssh":
            return {
                "source_ip": src, "dest_ip": random.choice(INTERNAL_IPS),
                "source_port": random.randint(42000, 64000), "dest_port": 22,
                "protocol": "SSH", "event_type": "Authorized SSH Session",
                "packet_count": random.randint(12, 34), "bytes_transferred": random.randint(2800, 12500),
                "duration_ms": round(random.uniform(220, 1100), 1),
                "failed_attempts": random.choice([0, 0, 0, 1]), "flags": "PSH-ACK",
            }
        if sub == "api":
            return {
                "source_ip": src, "dest_ip": random.choice(INTERNAL_IPS + SAFE_EXTERNAL_IPS[:3]),
                "source_port": random.randint(40000, 64000), "dest_port": random.choice([443, 8080, 5432]),
                "protocol": "HTTPS", "event_type": "Internal API Call",
                "packet_count": random.randint(14, 52), "bytes_transferred": random.randint(6000, 34000),
                "duration_ms": round(random.uniform(80, 520), 1), "failed_attempts": 0, "flags": "ACK",
            }
        return {
            "source_ip": src, "dest_ip": dst,
            "source_port": random.randint(40000, 64000), "dest_port": 80,
            "protocol": "HTTP", "event_type": "Standard HTTP GET",
            "packet_count": random.randint(6, 28), "bytes_transferred": random.randint(1800, 16000),
            "duration_ms": round(random.uniform(60, 420), 1), "failed_attempts": 0, "flags": "ACK",
        }

    if scenario == "brute_force":
        return {
            "source_ip": random.choice(SUSPICIOUS_EXTERNAL_IPS),
            "dest_ip": random.choice(INTERNAL_IPS[:4]),
            "source_port": random.randint(30000, 64000),
            "dest_port": random.choice([22, 3389, 443]),
            "protocol": random.choice(["SSH", "TCP", "HTTPS"]),
            "event_type": "Suspicious Login Pattern",
            "packet_count": random.randint(140, 480),
            "bytes_transferred": random.randint(18000, 88000),
            "duration_ms": round(random.uniform(450, 2400), 1),
            "failed_attempts": random.randint(12, 46),
            "flags": "SYN-ACK",
        }

    if scenario == "port_scan":
        return {
            "source_ip": random.choice(SUSPICIOUS_EXTERNAL_IPS),
            "dest_ip": random.choice(INTERNAL_IPS),
            "source_port": random.randint(15000, 60000),
            "dest_port": random.choice([23, 445, 3389, 1433, 6379, 5555, 8444]),
            "protocol": "TCP",
            "event_type": "Port Scan Sweep",
            "packet_count": random.randint(260, 920),
            "bytes_transferred": random.randint(9000, 38000),
            "duration_ms": round(random.uniform(90, 480), 1),
            "failed_attempts": random.randint(6, 20),
            "flags": "SYN",
        }

    if scenario == "traffic_spike":
        return {
            "source_ip": random.choice(SUSPICIOUS_EXTERNAL_IPS),
            "dest_ip": random.choice(INTERNAL_IPS[:3]),
            "source_port": random.randint(1024, 65000),
            "dest_port": random.choice([80, 443, 53]),
            "protocol": random.choice(["UDP", "TCP", "ICMP"]),
            "event_type": "Unusual Traffic Spike",
            "packet_count": random.randint(1800, 7800),
            "bytes_transferred": random.randint(650000, 3400000),
            "duration_ms": round(random.uniform(140, 1100), 1),
            "failed_attempts": random.randint(0, 6),
            "flags": "SYN-FLOOD",
        }

    if scenario == "exfiltration":
        return {
            "source_ip": random.choice(INTERNAL_IPS),
            "dest_ip": random.choice(SUSPICIOUS_EXTERNAL_IPS),
            "source_port": random.randint(40000, 64000),
            "dest_port": random.choice([4444, 8444, 9001, 443]),
            "protocol": random.choice(["HTTPS", "TCP"]),
            "event_type": "Outbound Volume Anomaly",
            "packet_count": random.randint(900, 3400),
            "bytes_transferred": random.randint(1200000, 6200000),
            "duration_ms": round(random.uniform(2200, 9800), 1),
            "failed_attempts": random.randint(0, 2),
            "flags": "PSH-ACK",
        }

    # c2_beacon
    return {
        "source_ip": random.choice(INTERNAL_IPS),
        "dest_ip": random.choice(SUSPICIOUS_EXTERNAL_IPS),
        "source_port": random.randint(40000, 64000),
        "dest_port": random.choice([4444, 6667, 31337, 1337, 9001]),
        "protocol": "TCP",
        "event_type": "Suspicious Connection Attempt",
        "packet_count": random.randint(85, 290),
        "bytes_transferred": random.randint(6500, 34000),
        "duration_ms": round(random.uniform(1800, 7600), 1),
        "failed_attempts": random.randint(3, 12),
        "flags": "SYN-RST",
    }


def check_scapy_status() -> dict:
    """Safely inspect whether Scapy is installed and passive capture is permitted."""
    try:
        import scapy.all as scapy_all  # type: ignore

        interfaces = []
        try:
            interfaces = list(scapy_all.get_if_list())[:8]
        except Exception:
            interfaces = []

        has_root = hasattr(os, "geteuid") and os.geteuid() == 0
        return {
            "installed": True,
            "version": getattr(scapy_all, "__version__", "2.6.x"),
            "interfaces": interfaces,
            "has_capture_privileges": has_root,
            "mode": "passive_ready" if has_root else "demo_fallback",
            "message": (
                "Scapy is available for authorized passive packet metadata inspection."
                if has_root
                else "Scapy is installed; running safely in Demo Simulation mode (unprivileged user cannot open raw sockets)."
            ),
        }
    except Exception as exc:
        return {
            "installed": False,
            "version": None,
            "interfaces": [],
            "has_capture_privileges": False,
            "mode": "demo_fallback",
            "message": f"Scapy unavailable ({exc.__class__.__name__}); using Demo Simulation mode.",
        }


class DemoMonitorService:
    """Background thread service emitting simulated DEMO DATA network events through the ML engine."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._db_path: str | None = None
        self._running = False
        self._generated_count = 0
        self._started_at: str | None = None
        self._last_event_at: str | None = None
        self._interval_sec = 2.5

    def configure(self, db_path: str) -> None:
        with self._lock:
            self._db_path = db_path

    def status(self) -> dict:
        with self._lock:
            return {
                "running": self._running,
                "mode": "DEMO DATA",
                "interval_seconds": self._interval_sec,
                "events_generated_session": self._generated_count,
                "started_at": self._started_at,
                "last_event_at": self._last_event_at,
            }

    def start(self, interval_seconds: float | None = None, initial_burst: int = 3) -> dict:
        with self._lock:
            if not self._db_path:
                raise RuntimeError("DemoMonitorService not configured with db_path")
            if self._running:
                return self.status()

            if interval_seconds is not None:
                self._interval_sec = max(1.0, min(float(interval_seconds), 30.0))
            else:
                try:
                    conn = get_connection(self._db_path)
                    saved = float(get_setting(conn, "demo_interval_seconds", "2.5"))
                    conn.close()
                    self._interval_sec = max(1.0, min(saved, 30.0))
                except Exception:
                    self._interval_sec = 2.5

            self._stop_event.clear()
            self._running = True
            self._started_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            self._generated_count = 0

        # Emit an immediate burst so the user sees live updates right away
        if initial_burst > 0:
            self.generate_batch(count=initial_burst)

        with self._lock:
            self._thread = threading.Thread(target=self._run_loop, name="vyroxis-demo-monitor", daemon=True)
            self._thread.start()
        return self.status()

    def stop(self) -> dict:
        with self._lock:
            self._running = False
            self._stop_event.set()
            thread = self._thread
        if thread and thread.is_alive():
            thread.join(timeout=2.0)
        return self.status()

    def generate_batch(self, count: int = 5, scenarios: list[str] | None = None) -> list[dict]:
        count = max(1, min(int(count), 25))
        results = []
        conn = get_connection(self._db_path)
        try:
            for i in range(count):
                sc = scenarios[i] if scenarios and i < len(scenarios) else None
                raw = generate_synthetic_event(scenario=sc)
                res = ingest_event(conn, raw, is_demo=True, commit=False)
                results.append(res)
            conn.commit()
            with self._lock:
                self._generated_count += len(results)
                if results:
                    self._last_event_at = results[-1]["timestamp"]
        finally:
            conn.close()
        return results

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                conn = get_connection(self._db_path)
                try:
                    raw = generate_synthetic_event()
                    res = ingest_event(conn, raw, is_demo=True, commit=True)
                    with self._lock:
                        self._generated_count += 1
                        self._last_event_at = res["timestamp"]
                finally:
                    conn.close()
            except Exception:
                # Never crash background simulator thread
                pass
            self._stop_event.wait(timeout=self._interval_sec)


demo_monitor = DemoMonitorService()
