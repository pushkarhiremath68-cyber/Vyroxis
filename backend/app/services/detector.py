"""Fit scikit-learn Isolation Forest directly on uploaded network log batches."""

import math
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
from app.services.triage import classify_and_triage

MIN_ROWS_FOR_DETECTION = 10
COMMON_PORTS = {80, 443, 53, 22, 25, 123, 5432, 3306, 8080, 587}

FEATURES = [
    ("packet_count", "Packet Count", True),
    ("bytes_transferred", "Bytes Transferred", True),
    ("duration_ms", "Duration (ms)", True),
    ("failed_attempts", "Failed Attempts", False),
    ("bytes_per_packet", "Bytes / Packet", True),
    ("packets_per_sec", "Packets / Sec", True),
    ("is_unusual_port", "Unusual Port", False),
]


def _fmt_num(val: float) -> str:
    """Format numbers cleanly for human-readable alert explanations (no scientific notation)."""
    if abs(val) >= 100:
        return f"{val:,.0f}"
    if float(val).is_integer():
        return f"{int(val)}"
    return f"{val:,.2f}".rstrip("0").rstrip(".")


def _enrich_features(row: dict) -> dict[str, float]:
    pkts = max(float(row["packet_count"]), 1.0)
    bts = max(float(row["bytes_transferred"]), 0.0)
    dur = max(float(row["duration_ms"]), 1.0)
    fails = max(float(row["failed_attempts"]), 0.0)
    port = int(row["dest_port"])
    return {
        "packet_count": pkts,
        "bytes_transferred": bts,
        "duration_ms": dur,
        "failed_attempts": fails,
        "bytes_per_packet": round(bts / pkts, 2),
        "packets_per_sec": round(pkts / max(dur / 1000.0, 0.01), 2),
        "is_unusual_port": 0.0 if port in COMMON_PORTS else 1.0,
    }


def _severity_from_score(score: float, anomaly_scores: np.ndarray) -> str:
    """Assign Critical/High/Medium/Low severity relative to flagged scores in the batch."""
    if len(anomaly_scores) == 0:
        return "Medium"
    min_s = float(np.min(anomaly_scores))
    span = float(np.max(anomaly_scores) - min_s)
    if span < 1e-6:
        return "High" if score < -0.05 else "Medium"
    rel = (score - min_s) / span  # 0.0 = most anomalous, 1.0 = least anomalous
    if rel <= 0.25:
        return "Critical"
    if rel <= 0.55:
        return "High"
    if rel <= 0.85:
        return "Medium"
    return "Low"


def _impact_label(key: str, obs: float, mean: float, z: float | None) -> str:
    if key == "is_unusual_port":
        return "Unusual port" if obs >= 0.5 and mean < 0.5 else "Normal"
    if obs == mean:
        return "Normal"
    if z is None:
        return "Different" if abs(obs - mean) > 0 else "Normal"
    if z >= 3.0:
        return "Much higher"
    if z >= 1.5:
        return "Higher"
    if z <= -3.0:
        return "Much lower"
    if z <= -1.5:
        return "Lower"
    return "Normal"


def detect_anomalies(rows: list[dict], contamination: float = 0.10) -> tuple[list[dict], list[dict], dict]:
    """Fit StandardScaler + IsolationForest directly on the uploaded rows.

    Returns (scored_events, alert_candidates, baseline_stats).
    """
    if len(rows) < MIN_ROWS_FOR_DETECTION:
        raise ValueError(
            f"At least {MIN_ROWS_FOR_DETECTION} valid rows are required to run Isolation Forest (got {len(rows)})."
        )

    contam = float(contamination)
    if not math.isfinite(contam) or contam < 0.01 or contam > 0.40:
        raise ValueError("Sensitivity must be a finite number between 0.01 and 0.40.")

    enriched = [_enrich_features(r) for r in rows]

    raw_matrix = np.asarray(
        [[e[key] for key, _, _ in FEATURES] for e in enriched],
        dtype=float,
    )
    if not np.all(np.isfinite(raw_matrix)):
        raise ValueError("Uploaded data contains invalid non-finite numeric values.")

    proc_matrix = raw_matrix.copy()
    for col_idx, (_, _, log_scale) in enumerate(FEATURES):
        if log_scale:
            proc_matrix[:, col_idx] = np.log1p(np.maximum(proc_matrix[:, col_idx], 0.0))

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(proc_matrix)

    model = IsolationForest(
        n_estimators=150,
        contamination=contam,
        random_state=42,
        n_jobs=1,
    )
    preds = model.fit_predict(X_scaled)
    scores = model.decision_function(X_scaled)

    flagged_scores = scores[preds == -1]

    # Evaluate deterministic rules on EVERY row so high-volume attacks (e.g., 30-40% brute force)
    # are always detected even when Isolation Forest treats them as frequent/inliers.
    base_severities = [
        _severity_from_score(round(float(scores[i]), 4), flagged_scores) if bool(preds[i] == -1) else "Low"
        for i in range(len(rows))
    ]
    triage_results = [
        classify_and_triage(rows[i], enriched[i], base_severities[i])
        for i in range(len(rows))
    ]
    is_flagged = [
        bool(preds[i] == -1) or bool(triage_results[i].get("rule_triggered"))
        for i in range(len(rows))
    ]

    # Normal baseline computed strictly from rows flagged by NEITHER ML nor deterministic rules
    normal_mask = np.asarray([not flag for flag in is_flagged], dtype=bool)
    ref_matrix = raw_matrix[normal_mask] if np.any(normal_mask) else raw_matrix

    baseline = {}
    for col_idx, (key, label, _) in enumerate(FEATURES):
        col_vals = ref_matrix[:, col_idx]
        baseline[key] = {
            "label": label,
            "mean": round(float(np.mean(col_vals)), 2),
            "median": round(float(np.median(col_vals)), 2),
            "std": round(float(np.std(col_vals)), 4),
        }

    scored_events: list[dict] = []
    alerts: list[dict] = []

    for idx, row in enumerate(rows):
        ml_flagged = bool(preds[idx] == -1)
        triage = triage_results[idx]
        rule_hit = bool(triage.get("rule_triggered"))
        is_anomaly = ml_flagged or rule_hit
        score = round(float(scores[idx]), 4)
        severity = triage["severity"] if is_anomaly else "Low"

        if ml_flagged and rule_hit:
            detection_source = "ML + Rule"
        elif rule_hit:
            detection_source = "Rule"
        elif ml_flagged:
            detection_source = "ML"
        else:
            detection_source = "Normal"

        event_record = {
            **row,
            "derived_features": enriched[idx],
            "anomaly_score": score,
            "is_anomaly": is_anomaly,
            "ml_anomaly": ml_flagged,
            "detection_source": detection_source,
            "severity": severity,
        }
        scored_events.append(event_record)

        if is_anomaly:
            comparisons = []
            reason_candidates: list[tuple[float, str]] = []

            for col_idx, (key, label, _) in enumerate(FEATURES):
                obs = round(float(raw_matrix[idx, col_idx]), 2)
                st = baseline[key]
                std = st["std"]
                if std < 1e-6:
                    # Constant normal baseline: avoid misleading z=1000.0 spikes
                    z_val = None
                    is_unusual = abs(obs - st["mean"]) > 0
                    sort_strength = 999.0 if (key == "is_unusual_port" and obs >= 0.5) else (500.0 if is_unusual else 0.0)
                else:
                    z_val = round(float((obs - st["mean"]) / std), 2)
                    is_unusual = abs(z_val) >= 1.5 and obs != st["mean"]
                    sort_strength = abs(z_val)

                ratio = round(obs / st["mean"], 1) if st["mean"] > 0 else None
                impact = _impact_label(key, obs, st["mean"], z_val)

                comparisons.append({
                    "feature": key,
                    "label": label,
                    "observed": obs,
                    "normal_mean": st["mean"],
                    "normal_median": st["median"],
                    "z_score": z_val,
                    "ratio": ratio,
                    "impact": impact,
                    "is_unusual": is_unusual,
                })

                if is_unusual:
                    if key == "is_unusual_port" and obs >= 0.5:
                        reason_candidates.append((sort_strength, f"uncommon destination port ({row['dest_port']})"))
                    elif ratio is not None and ratio >= 1.5:
                        reason_candidates.append(
                            (sort_strength, f"{label.lower()} is {_fmt_num(obs)} vs normal avg {_fmt_num(st['mean'])} ({_fmt_num(ratio)}× higher)")
                        )
                    elif ratio is not None and 0 < ratio <= 0.6:
                        reason_candidates.append(
                            (sort_strength, f"{label.lower()} is {_fmt_num(obs)} vs normal avg {_fmt_num(st['mean'])} (lower than usual)")
                        )
                    else:
                        reason_candidates.append(
                            (sort_strength, f"{label.lower()} is {_fmt_num(obs)} vs normal avg {_fmt_num(st['mean'])}")
                        )

            comparisons.sort(
                key=lambda c: (
                    1 if c["is_unusual"] else 0,
                    999.0 if (c["feature"] == "is_unusual_port" and c["is_unusual"]) else (abs(c["z_score"]) if c["z_score"] is not None else (500.0 if c["is_unusual"] else 0.0)),
                ),
                reverse=True,
            )
            reason_candidates.sort(key=lambda item: item[0], reverse=True)
            top_reasons = [text for _, text in reason_candidates[:3]]

            if rule_hit and not ml_flagged:
                prefix = f"Flagged by security rule ({triage['category']})"
                if top_reasons:
                    explanation = prefix + ": " + "; ".join(top_reasons) + "."
                else:
                    explanation = prefix + ": " + triage["triage_reason"]
            elif top_reasons:
                explanation = "Flagged because " + "; ".join(top_reasons) + "."
            else:
                top_f = comparisons[0]
                explanation = (
                    f"Flagged based on combined traffic pattern differences "
                    f"(largest difference: {top_f['label']} {_fmt_num(top_f['observed'])} vs normal avg {_fmt_num(top_f['normal_mean'])})."
                )

            alerts.append({
                "event_index": idx,
                "timestamp": row["timestamp"],
                "source_ip": row["source_ip"],
                "dest_ip": row["dest_ip"],
                "dest_port": row["dest_port"],
                "protocol": row["protocol"],
                "severity": severity,
                "category": triage["category"],
                "detection_source": detection_source,
                "triage_decision": triage["triage_decision"],
                "triage_confidence": triage["triage_confidence"],
                "triage_reason": triage["triage_reason"],
                "recommended_action": triage["recommended_action"],
                "recommended_label": triage["recommended_label"],
                "anomaly_score": score,
                "status": "Open",
                "explanation": explanation,
                "feature_comparisons": comparisons,
                "event_values": {
                    "packet_count": row["packet_count"],
                    "bytes_transferred": row["bytes_transferred"],
                    "duration_ms": row["duration_ms"],
                    "failed_attempts": row["failed_attempts"],
                    "dest_port": row["dest_port"],
                    "protocol": row["protocol"],
                },
            })

    return scored_events, alerts, baseline
