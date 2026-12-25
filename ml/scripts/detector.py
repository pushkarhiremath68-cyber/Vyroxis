"""Real-time Isolation Forest threat inference and explainability engine."""

import json
from pathlib import Path
import threading
import joblib
import numpy as np
import pandas as pd

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
COMMON_PORTS = {80, 443, 53, 22, 25, 123, 5432, 3306, 8080, 587}
HIGH_RISK_PORTS = {4444, 6667, 31337, 1337, 9001, 5555, 8444, 2323, 23, 445, 3389, 1433, 6379}


class ThreatDetector:
    """Thread-safe wrapper around the trained Isolation Forest model and explainability engine."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.model = None
        self.scaler = None
        self.metadata = {}
        self.load()

    def load(self) -> None:
        with self._lock:
            model_path = MODELS_DIR / "isolation_forest.joblib"
            scaler_path = MODELS_DIR / "scaler.joblib"
            meta_path = MODELS_DIR / "model_metadata.json"

            if not (model_path.exists() and scaler_path.exists() and meta_path.exists()):
                # Auto-train on first run if artifacts are absent
                import sys
                scripts_dir = str(Path(__file__).resolve().parent)
                if scripts_dir not in sys.path:
                    sys.path.insert(0, scripts_dir)
                from train_model import train_and_save_model
                train_and_save_model()

            self.model = joblib.load(model_path)
            if hasattr(self.model, "n_jobs"):
                self.model.n_jobs = 1
            self.scaler = joblib.load(scaler_path)
            with open(meta_path, "r", encoding="utf-8") as f:
                self.metadata = json.load(f)

    def get_info(self) -> dict:
        with self._lock:
            return dict(self.metadata)

    def retrain(self, contamination: float = 0.14) -> dict:
        import sys
        scripts_dir = str(Path(__file__).resolve().parent)
        if scripts_dir not in sys.path:
            sys.path.insert(0, scripts_dir)
        from train_model import train_and_save_model
        metadata = train_and_save_model(contamination=contamination)
        self.load()
        return metadata

    def analyze(self, event: dict, sensitivity_offset: float = 0.0) -> dict:
        """Analyze a single network traffic event dictionary and return risk assessment & explanation.

        sensitivity_offset shifts the anomaly decision threshold:
          positive => more sensitive (flags more events)
          negative => stricter (flags fewer events)
        """
        packet_count = max(int(event.get("packet_count", 1)), 1)
        bytes_transferred = max(int(event.get("bytes_transferred", 0)), 0)
        duration_ms = max(float(event.get("duration_ms", 50.0)), 1.0)
        failed_attempts = max(int(event.get("failed_attempts", 0)), 0)
        dest_port = int(event.get("dest_port", 443))
        protocol = str(event.get("protocol", "HTTPS")).upper()
        event_type_hint = str(event.get("event_type", "")).strip()

        bytes_per_packet = round(bytes_transferred / packet_count, 2)
        packets_per_sec = round(packet_count / max(duration_ms / 1000.0, 0.01), 2)
        common_ports = set(self.metadata.get("common_ports", COMMON_PORTS))
        is_unusual_port = 0 if dest_port in common_ports else 1

        raw_features = {
            "packet_count": float(packet_count),
            "bytes_transferred": float(bytes_transferred),
            "duration_ms": float(duration_ms),
            "failed_attempts": float(failed_attempts),
            "bytes_per_packet": float(bytes_per_packet),
            "packets_per_sec": float(packets_per_sec),
            "is_unusual_port": float(is_unusual_port),
        }

        feature_cols = self.metadata["feature_columns"]
        log_cols = set(self.metadata.get("log_transform_columns", []))

        with self._lock:
            row = pd.DataFrame([{col: raw_features[col] for col in feature_cols}])
            for col in log_cols:
                if col in row.columns:
                    row[col] = np.log1p(row[col].clip(lower=0))
            X_scaled = self.scaler.transform(row)
            anomaly_score = float(self.model.decision_function(X_scaled)[0])
            raw_pred = int(self.model.predict(X_scaled)[0])
            stats = self.metadata.get("feature_stats", {})
            cal = self.metadata.get("score_calibration", {})

        # Adjust prediction with sensitivity setting (0.0 default)
        is_anomaly = (raw_pred == -1) or (anomaly_score < sensitivity_offset)

        # Compute z-score deviations against NORMAL baseline for explainability
        contributions = []
        reason_clauses = []
        total_weight = 0.0

        for col in feature_cols:
            st = stats.get(col, {})
            mean = float(st.get("mean", 0.0))
            std = float(st.get("std", 1.0)) or 1.0
            val = raw_features[col]
            z = (val - mean) / std
            abs_z = abs(z)

            # Weight positive risk deviations more heavily for security metrics
            risk_z = z if col in ("packet_count", "bytes_transferred", "failed_attempts", "packets_per_sec", "is_unusual_port") else abs_z * 0.65
            weight = max(risk_z, 0.0)
            total_weight += weight

            contributions.append({
                "feature": col,
                "label": st.get("label", col),
                "value": round(val, 2),
                "baseline_mean": round(mean, 2),
                "z_score": round(z, 2),
                "_weight": weight,
            })

        for item in contributions:
            if total_weight > 0:
                item["contribution_pct"] = round((item["_weight"] / total_weight) * 100.0, 1)
            else:
                item["contribution_pct"] = round(100.0 / len(contributions), 1)
            item.pop("_weight", None)

        contributions.sort(key=lambda x: x["contribution_pct"], reverse=True)

        # Human-readable diagnostic clauses
        if failed_attempts >= 8:
            reason_clauses.append(f"elevated failed login attempts ({failed_attempts} vs normal ~{stats.get('failed_attempts', {}).get('mean', 0.1):.1f})")
        elif failed_attempts >= 4:
            reason_clauses.append(f"multiple failed authentication attempts ({failed_attempts})")

        if dest_port in HIGH_RISK_PORTS:
            reason_clauses.append(f"connection targeting high-risk port {dest_port}")
        elif is_unusual_port:
            reason_clauses.append(f"non-standard destination port {dest_port}")

        if packets_per_sec >= 250:
            reason_clauses.append(f"burst packet rate ({packets_per_sec:.0f} pkt/s)")
        elif packet_count >= 500:
            reason_clauses.append(f"abnormally high packet volume ({packet_count:,} packets)")

        if bytes_transferred >= 500_000:
            mb = bytes_transferred / (1024 * 1024)
            reason_clauses.append(f"large data transfer ({mb:.2f} MB vs normal ~{(stats.get('bytes_transferred', {}).get('mean', 12000)/1024):.1f} KB)")

        if duration_ms >= 3500:
            reason_clauses.append(f"prolonged session duration ({duration_ms/1000:.1f}s)")

        # Compute calibrated confidence score (0-99%) based on score distance from decision boundary
        p05 = float(cal.get("p05", -0.10))
        min_s = float(cal.get("min", -0.25))
        median_s = float(cal.get("median", 0.08))

        if is_anomaly:
            # Stronger negative score -> higher confidence that it is a true anomaly
            span = max(sensitivity_offset - min_s, 0.08)
            norm = np.clip((sensitivity_offset - anomaly_score) / span, 0.0, 1.0)
            bonus = min(len(reason_clauses) * 5.0, 15.0)
            confidence = float(np.clip(58.0 + norm * 32.0 + bonus, 55.0, 99.2))
        else:
            span = max(median_s - sensitivity_offset, 0.08)
            norm = np.clip((anomaly_score - sensitivity_offset) / span, 0.0, 1.0)
            confidence = float(np.clip(62.0 + norm * 34.0, 58.0, 98.5))

        # Assign risk level combining Isolation Forest score + concrete severity indicators
        risk_signals = 0
        if anomaly_score <= min_s * 0.65 or anomaly_score <= p05 - 0.03:
            risk_signals += 3
        elif anomaly_score <= p05:
            risk_signals += 2
        elif is_anomaly:
            risk_signals += 1

        if failed_attempts >= 20 or bytes_transferred >= 1_500_000 or packet_count >= 2500:
            risk_signals += 2
        elif failed_attempts >= 8 or bytes_transferred >= 450_000 or packet_count >= 600 or dest_port in HIGH_RISK_PORTS:
            risk_signals += 1

        if not is_anomaly and failed_attempts < 4 and dest_port not in HIGH_RISK_PORTS:
            risk_level = "Low"
        elif risk_signals >= 4:
            risk_level = "Critical"
        elif risk_signals == 3:
            risk_level = "High"
        elif risk_signals >= 1:
            risk_level = "Medium"
        else:
            risk_level = "Low"

        # Classify threat category & title
        if not is_anomaly and risk_level == "Low":
            category = "Normal"
            title = event_type_hint or f"Normal {protocol} Traffic"
            detection_status = "Normal"
            recommended_action = "No action required. Continue baseline monitoring."
            explanation = (
                f"Traffic metrics fall within learned Isolation Forest normal baseline "
                f"(score {anomaly_score:.3f}, {packet_count} pkts, {bytes_transferred:,} bytes, port {dest_port})."
            )
        else:
            if failed_attempts >= 8:
                category = "Brute Force"
                title = f"Suspicious Login / Brute Force ({protocol}:{dest_port})"
                recommended_action = "Enable rate limiting / lockout policy, verify MFA status, and simulate blocking the source IP."
            elif bytes_transferred >= 700_000 and duration_ms >= 1500:
                category = "Data Exfiltration"
                title = f"Potential Data Exfiltration ({protocol}:{dest_port})"
                recommended_action = "Inspect outbound payload destination, isolate affected host (simulated), and review DLP logs."
            elif packet_count >= 1000 or packets_per_sec >= 400:
                category = "Traffic Spike / DDoS"
                title = f"Anomalous Traffic Spike / Flood ({protocol})"
                recommended_action = "Approve simulated IP block or upstream throttling and monitor interface saturation."
            elif dest_port in HIGH_RISK_PORTS and bytes_transferred < 60_000 and failed_attempts < 8:
                if packet_count >= 150:
                    category = "Port Scan"
                    title = f"Port Scan / Reconnaissance ({protocol}:{dest_port})"
                    recommended_action = "Log reconnaissance source, tighten ingress firewall rules, and simulate source IP block."
                else:
                    category = "Suspicious Connection"
                    title = f"Suspicious C2 / Backdoor Probe (Port {dest_port})"
                    recommended_action = "Audit initiating process on host, block destination indicator in demo firewall, and escalate."
            elif packet_count >= 160 and bytes_per_packet < 90:
                category = "Port Scan"
                title = f"Rapid Probe / Port Scan ({protocol})"
                recommended_action = "Review sequential port access attempts and consider simulating temporary IP quarantine."
            else:
                category = "Anomalous Behavior"
                title = event_type_hint or f"Anomalous {protocol} Activity (Port {dest_port})"
                recommended_action = "Investigate endpoint telemetry and correlate with recent authentication logs."

            detection_status = "Flagged" if risk_level in ("Critical", "High") else "Suspicious"
            clause_str = "; ".join(reason_clauses) if reason_clauses else "multi-feature deviation from baseline cluster"
            explanation = (
                f"Flagged by Isolation Forest (score {anomaly_score:.3f}, {confidence:.1f}% confidence) "
                f"due to {clause_str}."
            )

        return {
            "is_anomaly": bool(is_anomaly or risk_level != "Low"),
            "anomaly_score": round(anomaly_score, 4),
            "confidence": round(confidence, 1),
            "risk_level": risk_level,
            "detection_status": detection_status,
            "category": category,
            "title": title,
            "explanation": explanation,
            "recommended_action": recommended_action,
            "feature_contributions": contributions[:6],
            "derived_features": {
                "bytes_per_packet": bytes_per_packet,
                "packets_per_sec": packets_per_sec,
                "is_unusual_port": bool(is_unusual_port),
            },
        }
