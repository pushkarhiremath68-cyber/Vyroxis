# VYROXIS — AI-Powered Autonomous Cyber Threat Detection and Response System

> **"See the Threat. Predict the Attack. Defend the Future."**

VYROXIS is a full-stack enterprise-style cybersecurity web application built for real-time network telemetry monitoring, Scikit-learn anomaly detection, alert triage, incident response simulation, and downloadable executive reporting.

> **Academic & Ethical Safety Notice:** VYROXIS operates safely in **Demo Mode** by default. All simulated events are clearly labeled **`DEMO DATA`**. Defensive actions (including simulated IP blocking) only modify application database state and never execute destructive firewall rules, inject packets, or disrupt real networks. Scapy integration is restricted to read-only environment inspection / authorized passive metadata monitoring.

---

## Key Features

- **Authentication & RBAC:** Secure `pbkdf2:sha256` password hashing (Werkzeug), signed expiring bearer tokens (`itsdangerous`) with server-side logout revocation, HttpOnly cookie fallback, protected routes, **Account Information updates** (`PUT /api/auth/account`), **Change Password** (`POST /api/auth/change-password`), and Admin/Analyst role checks.
- **Enterprise SOC Dashboard:** Live KPI cards (**Devices Monitored**, **Total Network Events**, **Safe Activities**, **Suspicious Activities**, **Detected Threats**, **Critical Alerts**), dynamic Security Posture score (`SECURE` / `GUARDED` / `ELEVATED` / `CRITICAL`), explicit **`START MONITORING`** and **`STOP MONITORING`** buttons, Chart.js interactive visualizations (Hourly Activity Timeline, Severity Distribution Doughnut, Protocol Bar chart), and Recent Incidents table.
- **AI Threat Detection Engine (`IsolationForest`):**
  - Trained on 2,500 synthetic network traffic records with log-scaled engineered features (`bytes_per_packet`, `packets_per_sec`, `is_unusual_port`, plus raw volume/auth metrics).
  - Assigns `Low`, `Medium`, `High`, or `Critical` severity, heuristic confidence scores (`%`), anomaly decision score, human-readable explanations with top feature deviations, and an explicit **Model Limitations** disclosure.
  - **Interactive Live Traffic Analyzer** on `/threat-detection` with one-click attack presets (Normal HTTPS, SSH Brute Force, Data Exfiltration, Traffic Spike / Flood) and admin model retraining.
- **Live Network Monitoring:** Real-time paginated table with Source/Destination IP, port, protocol, event type, risk level, detection status, multi-filter toolbar, search, attack burst simulator, and Event Inspection modal.
- **Threat Alerts Console:** Prioritized alert queue with severity chips, visual red indicator bars on unresolved Critical alerts, threat category tags, status filtering (`Open`, `Investigated`, `Acknowledged`, `Resolved`), **Mark Investigated** / Resolve actions, bulk Resolve, threat detail view, and one-click Escalate to Incident.
- **Incident Management & Safe Response:** Full lifecycle (`Open` → `Investigating` → `Contained` → `Resolved`), analyst notes, simulated defensive actions (`Simulate IP Block`, `Rate Limit Source`, `Isolate Host (Simulated)`, etc.), blocked IP list with Unblock, and complete audit history.
- **Security Reports & Exports:** Live executive report preview (including Devices Monitored, Safe/Suspicious events, Severity distribution, Incident history, and dynamic security improvement recommendations) plus real **PDF** (ReportLab) and **CSV** downloads.
- **Persistent Settings:** Monitoring Mode switcher (**Demo Mode** vs **Authorized Monitoring Mode**), ML sensitivity threshold slider, Demo Mode interval, alert preferences (minimum alert severity, critical alert banner highlight, auto-escalation toggle), Account Information editor, Change Password form, safe Scapy sensor diagnostics, and **`RESET DEMO`** database reset/re-seed.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 6, Tailwind CSS v3.4, Chart.js (`react-chartjs-2`), Lucide Icons, Axios, React Router v6 |
| Backend | Python 3.12, Flask 3.1, Flask-CORS, Werkzeug, itsdangerous |
| AI / ML | Scikit-learn 1.6 (`IsolationForest`, `StandardScaler`), NumPy, Pandas, Joblib |
| Database | SQLite 3 (WAL mode, foreign keys, indexed) |
| Reporting | ReportLab (PDF), RFC 4180 CSV |
| Network Sensor | Scapy 2.6 (safe read-only status check + authorized passive design with Demo Mode fallback) |
| Testing | Pytest |

---

## Project Structure

```text
vyroxis/
├── backend/
│   ├── run.py                       # Flask server entrypoint
│   └── app/
│       ├── __init__.py              # App factory, CORS, error handlers, optional SPA serving
│       ├── config.py                # Paths, token expiry, CORS settings
│       ├── db.py                    # SQLite connection & helpers
│       ├── api/                     # REST API blueprints (auth, dashboard, events, threats, alerts, incidents, monitor, reports, settings)
│       ├── services/                # ML bridge, event pipeline, demo simulator & Scapy checker, PDF/CSV report service
│       └── utils/                   # Auth decorators & input validators
├── ml/
│   ├── data/network_traffic_sample.csv
│   ├── models/                      # isolation_forest.joblib, scaler.joblib, model_metadata.json
│   └── scripts/
│       ├── generate_dataset.py      # Synthetic labeled traffic generator
│       ├── train_model.py           # Isolation Forest training & evaluation script
│       └── detector.py              # Real-time inference & explainability engine
├── database/
│   ├── schema.sql                   # Users, Network Events, Threats, Alerts, Incidents, Response Actions, Settings
│   ├── init_db.py                   # DB initializer + 80 ML-scored seed events
│   └── vyroxis.db                  # Auto-created SQLite database
├── frontend/
│   ├── package.json
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── src/
│       ├── components/              # Layout, Badges, Modal, Pagination, FeatureContributions, ProtectedRoute
│       ├── context/                 # AuthContext, MonitorContext, ToastContext
│       ├── pages/                   # Login, Dashboard, Monitoring, ThreatDetection, Alerts, Incidents, Reports, Settings
│       ├── services/api.js
│       └── utils/
├── docs/
│   ├── API_DOCUMENTATION.md
│   └── ARCHITECTURE.md
├── tests/test_api.py
├── requirements.txt
├── start.sh
└── README.md
```

---

## Demo Login Credentials

| Role | Email | Password | Permissions |
|---|---|---|---|
| Lead Admin | `admin@vyroxis.local` | `Admin@12345` | Full access (retrain ML, update settings, reset demo data, respond) |
| SOC Analyst | `analyst@vyroxis.local` | `Analyst@123` | Monitor, analyze, resolve alerts, manage incidents, export reports |

---

## Local Setup Instructions

### 1. Prerequisites
- Python 3.10+ (tested on Python 3.12)
- Node.js 18+ and npm

### 2. Backend, ML Model & Database Setup

```bash
git clone https://github.com/pushkarhiremath68-cyber/Vyroxis.git
cd Vyroxis
python3 -m venv .venv
source .venv/bin/activate          # On Windows: .venv\Scripts\activate
pip install -r requirements.txt

# Generate synthetic dataset & train Isolation Forest model
python ml/scripts/generate_dataset.py
python ml/scripts/train_model.py

# Initialize SQLite database & seed 80 ML-analyzed DEMO DATA events
python database/init_db.py
```

### 3. Frontend Setup

```bash
cd frontend
npm install
```

### 4. Run Locally (Two Terminals)

**Terminal 1 — Flask API (`http://localhost:5000`):**
```bash
source .venv/bin/activate
python backend/run.py
```

**Terminal 2 — React + Vite Dev Server (`http://localhost:5173`):**
```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser. Alternatively, run `./start.sh` on Linux/macOS.

### 5. Single-Server Production Preview (Optional)
```bash
cd frontend && npm run build && cd ..
source .venv/bin/activate
python backend/run.py
```
Flask automatically serves `frontend/dist` at `http://localhost:5000`.

### 6. Run Backend Tests
```bash
source .venv/bin/activate
pytest -v tests/test_api.py
```

---

## Model Evaluation Note

On the 25% holdout split (625 synthetic records) of `ml/data/network_traffic_sample.csv`, the trained Isolation Forest model achieves high separation across normal traffic and simulated attacks (`accuracy ~99.5%`, `precision ~96.6%`, `recall 100%`, `F1 ~0.983`). **Important:** Real enterprise network traffic is noisier and exhibits overlapping distributions, so production deployments should calibrate contamination thresholds on vetted historical traffic.

---

## College Project Demo Walkthrough

1. Sign in using the **Lead Admin** quick-fill button.
2. Point out the **Security Status** banner, KPIs, and Chart.js visualizations on **Dashboard**.
3. Click **Start Demo Monitoring** in the top header to stream real-time `DEMO DATA` events scored live by Isolation Forest.
4. Open **Live Monitoring**, filter by `Critical`, search an IP, and click **Inspect** to display feature attribution bars.
5. Open **Threat Detection**, click the **Data Exfiltration** preset, and press **Run ML Detection** to demonstrate live ML inference and explainability.
6. Visit **Alerts** to Acknowledge/Resolve alerts and escalate one to an incident.
7. Visit **Incident Management** to update analyst notes, approve **Simulate IP Block**, and show the Response History audit log.
8. Visit **Reports** and export both **PDF** and **CSV** files.
9. Visit **Settings** to demonstrate ML sensitivity tuning and safe Scapy sensor diagnostics.
