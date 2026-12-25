"""Static sample CSV and JSON log files downloaded only on explicit user request."""

import csv
import io
import json

SAMPLE_LOG_ROWS = [
    {"timestamp": "2026-12-25T08:00:12Z", "source_ip": "10.0.1.12", "dest_ip": "142.250.190.78", "protocol": "HTTPS", "dest_port": 443, "packet_count": 22, "bytes_transferred": 14200, "duration_ms": 340, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:04:30Z", "source_ip": "10.0.1.15", "dest_ip": "8.8.8.8", "protocol": "DNS", "dest_port": 53, "packet_count": 3, "bytes_transferred": 410, "duration_ms": 28, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:09:44Z", "source_ip": "10.0.1.24", "dest_ip": "104.21.45.12", "protocol": "HTTPS", "dest_port": 443, "packet_count": 18, "bytes_transferred": 11850, "duration_ms": 295, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:15:08Z", "source_ip": "10.0.2.10", "dest_ip": "10.0.1.5", "protocol": "SSH", "dest_port": 22, "packet_count": 16, "bytes_transferred": 5900, "duration_ms": 620, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:21:19Z", "source_ip": "10.0.1.31", "dest_ip": "151.101.65.121", "protocol": "HTTP", "dest_port": 80, "packet_count": 14, "bytes_transferred": 8400, "duration_ms": 210, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:27:55Z", "source_ip": "10.0.1.19", "dest_ip": "1.1.1.1", "protocol": "DNS", "dest_port": 53, "packet_count": 4, "bytes_transferred": 520, "duration_ms": 34, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:33:02Z", "source_ip": "198.51.100.47", "dest_ip": "10.0.1.5", "protocol": "SSH", "dest_port": 22, "packet_count": 380, "bytes_transferred": 74500, "duration_ms": 910, "failed_attempts": 36},
    {"timestamp": "2026-12-25T08:38:15Z", "source_ip": "10.0.1.27", "dest_ip": "13.107.42.14", "protocol": "HTTPS", "dest_port": 443, "packet_count": 25, "bytes_transferred": 16100, "duration_ms": 410, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:44:22Z", "source_ip": "10.0.2.18", "dest_ip": "52.94.236.248", "protocol": "HTTPS", "dest_port": 443, "packet_count": 29, "bytes_transferred": 19300, "duration_ms": 370, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:51:49Z", "source_ip": "10.0.1.14", "dest_ip": "8.8.8.8", "protocol": "DNS", "dest_port": 53, "packet_count": 2, "bytes_transferred": 320, "duration_ms": 22, "failed_attempts": 0},
    {"timestamp": "2026-12-25T08:57:03Z", "source_ip": "10.0.1.22", "dest_ip": "172.217.16.142", "protocol": "HTTPS", "dest_port": 443, "packet_count": 20, "bytes_transferred": 13600, "duration_ms": 330, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:02:11Z", "source_ip": "203.0.113.99", "dest_ip": "10.0.1.12", "protocol": "TCP", "dest_port": 4444, "packet_count": 640, "bytes_transferred": 24800, "duration_ms": 180, "failed_attempts": 14},
    {"timestamp": "2026-12-25T09:08:40Z", "source_ip": "10.0.1.41", "dest_ip": "104.21.45.12", "protocol": "HTTPS", "dest_port": 443, "packet_count": 24, "bytes_transferred": 15400, "duration_ms": 385, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:14:27Z", "source_ip": "10.0.1.16", "dest_ip": "10.0.2.4", "protocol": "HTTPS", "dest_port": 8080, "packet_count": 26, "bytes_transferred": 17200, "duration_ms": 265, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:19:05Z", "source_ip": "10.0.1.33", "dest_ip": "142.250.190.78", "protocol": "HTTP", "dest_port": 80, "packet_count": 11, "bytes_transferred": 6200, "duration_ms": 190, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:26:41Z", "source_ip": "10.0.2.21", "dest_ip": "192.0.2.154", "protocol": "TCP", "dest_port": 8444, "packet_count": 2850, "bytes_transferred": 4900000, "duration_ms": 6200, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:32:18Z", "source_ip": "10.0.1.12", "dest_ip": "1.1.1.1", "protocol": "DNS", "dest_port": 53, "packet_count": 3, "bytes_transferred": 390, "duration_ms": 25, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:38:52Z", "source_ip": "10.0.1.29", "dest_ip": "151.101.65.121", "protocol": "HTTPS", "dest_port": 443, "packet_count": 19, "bytes_transferred": 12900, "duration_ms": 310, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:44:06Z", "source_ip": "10.0.1.20", "dest_ip": "10.0.1.5", "protocol": "SSH", "dest_port": 22, "packet_count": 17, "bytes_transferred": 6100, "duration_ms": 540, "failed_attempts": 1},
    {"timestamp": "2026-12-25T09:51:33Z", "source_ip": "10.0.1.38", "dest_ip": "34.120.208.123", "protocol": "HTTPS", "dest_port": 443, "packet_count": 23, "bytes_transferred": 14800, "duration_ms": 360, "failed_attempts": 0},
    {"timestamp": "2026-12-25T09:57:14Z", "source_ip": "198.51.100.88", "dest_ip": "10.0.1.10", "protocol": "UDP", "dest_port": 80, "packet_count": 5200, "bytes_transferred": 2650000, "duration_ms": 280, "failed_attempts": 0},
    {"timestamp": "2026-12-25T10:03:20Z", "source_ip": "10.0.1.15", "dest_ip": "13.107.42.14", "protocol": "HTTPS", "dest_port": 443, "packet_count": 21, "bytes_transferred": 13500, "duration_ms": 325, "failed_attempts": 0},
    {"timestamp": "2026-12-25T10:09:45Z", "source_ip": "10.0.2.12", "dest_ip": "8.8.8.8", "protocol": "DNS", "dest_port": 53, "packet_count": 3, "bytes_transferred": 430, "duration_ms": 30, "failed_attempts": 0},
    {"timestamp": "2026-12-25T10:15:10Z", "source_ip": "10.0.1.24", "dest_ip": "54.239.28.85", "protocol": "HTTPS", "dest_port": 443, "packet_count": 27, "bytes_transferred": 18200, "duration_ms": 400, "failed_attempts": 0},
    {"timestamp": "2026-12-25T10:21:00Z", "source_ip": "10.0.1.19", "dest_ip": "142.250.190.78", "protocol": "HTTPS", "dest_port": 443, "packet_count": 20, "bytes_transferred": 12700, "duration_ms": 315, "failed_attempts": 0},
]

SAMPLE_HEADERS = [
    "timestamp", "source_ip", "dest_ip", "protocol",
    "dest_port", "packet_count", "bytes_transferred", "duration_ms", "failed_attempts",
]


def sample_csv_text() -> str:
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=SAMPLE_HEADERS)
    writer.writeheader()
    writer.writerows(SAMPLE_LOG_ROWS)
    return buf.getvalue()


def sample_json_text() -> str:
    return json.dumps(SAMPLE_LOG_ROWS, indent=2)
