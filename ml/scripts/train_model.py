"""Train and evaluate the Vyroxis Isolation Forest anomaly detection model.

Saves:
  - ml/models/isolation_forest.joblib
  - ml/models/scaler.joblib
  - ml/models/model_metadata.json
"""

from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

# Ensure sibling import works when invoked directly
SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from generate_dataset import generate_dataset

DATA_PATH = SCRIPTS_DIR.parent / "data" / "network_traffic_sample.csv"
MODELS_DIR = SCRIPTS_DIR.parent / "models"

FEATURE_COLUMNS = [
    "packet_count",
    "bytes_transferred",
    "duration_ms",
    "failed_attempts",
    "bytes_per_packet",
    "packets_per_sec",
    "is_unusual_port",
]

FEATURE_LABELS = {
    "packet_count": "Packet Count",
    "bytes_transferred": "Bytes Transferred",
    "duration_ms": "Connection Duration (ms)",
    "failed_attempts": "Failed Auth Attempts",
    "bytes_per_packet": "Bytes / Packet Ratio",
    "packets_per_sec": "Packet Burst Rate (pkt/s)",
    "is_unusual_port": "Unusual Destination Port",
}

COMMON_PORTS = {80, 443, 53, 22, 25, 123, 5432, 3306, 8080, 587}


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    if "bytes_per_packet" not in out.columns:
        out["bytes_per_packet"] = out["bytes_transferred"] / out["packet_count"].clip(lower=1)
    if "packets_per_sec" not in out.columns:
        out["packets_per_sec"] = out["packet_count"] / (out["duration_ms"].clip(lower=10.0) / 1000.0)
    if "is_unusual_port" not in out.columns:
        out["is_unusual_port"] = out["dest_port"].apply(lambda p: 0 if int(p) in COMMON_PORTS else 1)
    return out[FEATURE_COLUMNS].astype(float)


def train_and_save_model(contamination: float = 0.14, n_estimators: int = 200, random_state: int = 42) -> dict:
    if not DATA_PATH.exists():
        generate_dataset()

    df = pd.read_csv(DATA_PATH)
    X_raw = engineer_features(df)
    y = df["label"].astype(int).values

    # Log-transform skewed volume features before scaling for tighter normal clusters
    X_proc = X_raw.copy()
    for col in ("packet_count", "bytes_transferred", "duration_ms", "bytes_per_packet", "packets_per_sec"):
        X_proc[col] = np.log1p(X_proc[col].clip(lower=0))

    X_train, X_test, y_train, y_test = train_test_split(
        X_proc, y, test_size=0.25, random_state=random_state, stratify=y
    )

    # Fit scaler on training split (normal-heavy distribution)
    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)

    # Compute raw-space baseline statistics from NORMAL traffic only for explainability
    normal_mask = y == 0
    feature_stats = {}
    for col in FEATURE_COLUMNS:
        vals = X_raw.loc[normal_mask, col].astype(float)
        feature_stats[col] = {
            "label": FEATURE_LABELS[col],
            "mean": round(float(vals.mean()), 3),
            "std": round(float(max(vals.std(), 1e-3)), 3),
            "p95": round(float(vals.quantile(0.95)), 3),
            "p99": round(float(vals.quantile(0.99)), 3),
        }

    # Train Isolation Forest (unsupervised anomaly detector)
    model = IsolationForest(
        n_estimators=n_estimators,
        contamination=contamination,
        max_samples="auto",
        random_state=random_state,
        n_jobs=1,
    )
    model.fit(X_train_scaled)

    # Evaluate on hold-out test set
    test_scores = model.decision_function(X_test_scaled)
    test_preds = (model.predict(X_test_scaled) == -1).astype(int)

    # Lower decision_function => more anomalous, so negate for ROC-AUC
    auc = roc_auc_score(y_test, -test_scores)
    cm = confusion_matrix(y_test, test_preds).tolist()

    metrics = {
        "accuracy": round(float(accuracy_score(y_test, test_preds)), 4),
        "precision": round(float(precision_score(y_test, test_preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, test_preds, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_test, test_preds, zero_division=0)), 4),
        "roc_auc": round(float(auc), 4),
        "confusion_matrix": cm,
        "test_samples": int(len(y_test)),
        "train_samples": int(len(y_train)),
    }

    # Score percentiles on full training set for confidence score calibration
    train_scores = model.decision_function(X_train_scaled)
    metadata = {
        "model_name": "Vyroxis Isolation Forest v1.0",
        "algorithm": "Isolation Forest (scikit-learn)",
        "version": "1.0.0",
        "trained_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "feature_columns": FEATURE_COLUMNS,
        "feature_stats": feature_stats,
        "hyperparameters": {
            "n_estimators": n_estimators,
            "contamination": contamination,
            "random_state": random_state,
        },
        "score_calibration": {
            "min": round(float(np.min(train_scores)), 5),
            "p05": round(float(np.percentile(train_scores, 5)), 5),
            "p14": round(float(np.percentile(train_scores, 14)), 5),
            "median": round(float(np.median(train_scores)), 5),
            "p95": round(float(np.percentile(train_scores, 95)), 5),
            "max": round(float(np.max(train_scores)), 5),
        },
        "total_dataset_rows": int(len(df)),
        "anomaly_ratio": round(float(y.mean()), 4),
        "metrics": metrics,
        "log_transform_columns": [
            "packet_count", "bytes_transferred", "duration_ms", "bytes_per_packet", "packets_per_sec"
        ],
        "common_ports": sorted(list(COMMON_PORTS)),
    }

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, MODELS_DIR / "isolation_forest.joblib")
    joblib.dump(scaler, MODELS_DIR / "scaler.joblib")
    with open(MODELS_DIR / "model_metadata.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    print("Model trained successfully!")
    print(json.dumps(metrics, indent=2))
    return metadata


if __name__ == "__main__":
    train_and_save_model()
