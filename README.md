# Vyroxis — Cyber Threat Detection

A simplified, full-stack anomaly detection tool built with React, Tailwind CSS, Chart.js, Flask, scikit-learn `IsolationForest`, Firebase Authentication (Google Sign-In), and Firestore Enterprise.

## Scope (7 Core Features)

1. **Login:** Google Sign-In via Firebase Authentication (no custom passwords or hardcoded credentials).
2. **Data Input:** Upload `.csv` or `.json` network log files (max 5 MB, 10–5,000 rows) with strict validation, row-level errors, and downloadable sample CSV/JSON files.
3. **Detection:** Fits `StandardScaler` + `IsolationForest` directly on each uploaded dataset (no pre-trained synthetic model, no random/fake data).
4. **Dashboard:** `Total Events`, `Anomalies`, `Open Alerts`, and one time-series trend chart (empty state when no data is uploaded).
5. **Alerts Table:** Time, Source IP, Severity (`Critical`/`High` red, `Medium` amber, `Low` grey), Score, and Status (`Open`, `Blocked (Simulated)`, `Resolved`, `False Positive`), with filters and pagination.
6. **Alert Detail:** Plain-English explanation comparing observed values against the uploaded batch's normal baseline, plus working actions: **Block IP (Simulated)**, **Resolve**, and **False positive**.
7. **Action History:** Chronological audit log of every action taken in Firestore.

## API Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Cloud Run health check |
| `GET` | `/api/auth/me` | Verify Firebase ID token and sync user profile |
| `POST` | `/api/auth/logout` | Sign-out confirmation |
| `GET` | `/api/dashboard/summary` | `total_events`, `anomalies`, `open_alerts` |
| `GET` | `/api/dashboard/charts` | Single time-series `trend` array |
| `GET` | `/api/uploads` | Recent uploads for signed-in user |
| `POST` | `/api/uploads` | Validate CSV/JSON upload, fit `IsolationForest`, persist events & alerts |
| `GET` | `/api/uploads/sample/<csv\|json>` | Download static sample log file |
| `GET` | `/api/alerts` | Filtered, paginated alerts list |
| `GET` | `/api/alerts/<id>` | Alert details with feature comparisons vs. normal |
| `POST` | `/api/alerts/<id>/actions` | `block_ip_simulated`, `resolve`, or `false_positive` |
| `GET` | `/api/history` | Paginated action history |

## Local Setup

1. Copy `firebase-applet-config.example.json` to **both**:
   - `firebase-applet-config.json`
   - `frontend/src/firebase-applet-config.json`
   Fill in your Firebase Web App config and `firestoreDatabaseId` (never commit these files).
2. Configure Google Cloud Application Default Credentials (`GOOGLE_APPLICATION_CREDENTIALS` or `gcloud auth application-default login`) for Firestore Admin SDK access locally.
3. Run:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   cd frontend && npm install && npm run build && cd ..
   python backend/run.py
   ```
   Or run `./start.sh`.

## Run Tests

```bash
source .venv/bin/activate
pytest -v tests/test_simplified_api.py
```

> **Safety Notice:** **Block IP (Simulated)** records a simulated status inside Firestore only — it never changes real firewall rules or network interfaces.
