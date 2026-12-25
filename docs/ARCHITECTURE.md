# Vyroxis System Architecture

## High-Level Data Flow

```mermaid
flowchart LR
    UI["React + Tailwind + Chart.js SPA"] -->|REST + Bearer Token| API["Flask API Blueprints"]
    SIM["Demo Monitor Thread (DEMO DATA)"] --> PIPE["Event Ingestion Pipeline"]
    SCAPY["Scapy Safe Status / Authorized Passive Metadata"] -.-> SIM
    API --> PIPE
    PIPE --> ML["Scikit-learn IsolationForest Detector"]
    ML -->|Score + Confidence + Explanations| PIPE
    PIPE --> DB[("SQLite (WAL Mode)")]
    API --> DB
    API --> REP["ReportLab PDF & CSV Exporter"]
    REP --> DB
```

## Database Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ alerts : resolves
    users ||--o{ incidents : assigned
    users ||--o{ response_actions : approves
    network_events ||--o{ threats : triggers
    network_events ||--o{ alerts : generates
    threats ||--o{ alerts : notifies
    threats ||--o{ incidents : escalates
    alerts ||--o{ incidents : creates
    incidents ||--o{ response_actions : records
    threats ||--o{ response_actions : mitigates
```

## Machine Learning Pipeline

1. **Synthetic Dataset Generation (`ml/scripts/generate_dataset.py`):** Produces 2,500 labeled records spanning normal traffic (`HTTPS`, `HTTP`, `DNS`, `SSH`, `API`, `NTP`) and 5 simulated attack vectors (`brute_force`, `port_scan`, `traffic_spike`, `exfiltration`, `c2_beacon`).
2. **Feature Engineering (`ml/scripts/train_model.py`):** Uses 7 numeric features: `packet_count`, `bytes_transferred`, `duration_ms`, `failed_attempts`, `bytes_per_packet`, `packets_per_sec`, and `is_unusual_port`. Skewed traffic volume features are `log1p`-transformed and standardized using `StandardScaler`.
3. **Anomaly Detection:** `IsolationForest(n_estimators=200, contamination=0.14, n_jobs=1)` learns normal isolation depths without requiring attack labels during fitting.
4. **Explainability & Calibration (`ml/scripts/detector.py`):**
   - Computes z-scores relative to normal-only training statistics to rank feature contribution percentages.
   - Calibrates confidence scores from training score percentiles (`min`, `p05`, `median`).
   - Combines model decision scores with domain indicators (failed logins, high-risk ports, volume surges) to assign `Low` / `Medium` / `High` / `Critical` severity and actionable mitigation guidance.
