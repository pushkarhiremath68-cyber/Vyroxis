# Vyroxis REST API Documentation

Base URL: `http://localhost:5000/api`

All protected endpoints require either:
- `Authorization: Bearer <token>` header returned by `/api/auth/login`, or
- The `vyroxis_token` HttpOnly session cookie.

Errors return structured JSON: `{ "error": "Human-readable description" }`.

---

## Health & Authentication

### `GET /api/health`
Public liveness probe.
- **200 OK:** `{ "status": "ok", "service": "...", "demo_mode": true }`

### `POST /api/auth/login`
Authenticate and receive a signed 12-hour bearer token.
- **Request:** `{ "email": "admin@vyroxis.local", "password": "<password>" }`
- **200 OK:** `{ "token": "<signed>", "user": { "id", "username", "email", "full_name", "role", "last_login" } }`
- **401 Unauthorized:** Invalid credentials.

### `POST /api/auth/logout` *(Auth)*
Revokes the active token server-side and clears cookie.

### `GET /api/auth/me` *(Auth)*
Returns current authenticated operator profile.

---

## Dashboard

### `GET /api/dashboard/summary` *(Auth)*
Returns KPI counts (`total_events`, `threats_detected`, `critical_alerts`, `safe_events`, `open_alerts`, `open_incidents`, `blocked_ips_count`, `threats_last_hour`), computed `security_status`, `demo_monitor` state, `recent_incidents`, and `recent_alerts`.

### `GET /api/dashboard/charts` *(Auth)*
Returns `timeline` (hourly safe vs. threat counts), `severity_distribution`, `event_risk_distribution`, `protocols`, and `threat_categories`.

---

## Network Events

### `GET /api/events` *(Auth)*
Query params: `page`, `per_page` (max 100), `search`, `risk_level`, `protocol`, `status`, `event_type`, `anomalies_only=true`.

### `GET /api/events/:id` *(Auth)*
Returns full event metadata, `feature_contributions`, `metadata`, and linked threat record.

### `POST /api/events/analyze` *(Auth)*
Validates and analyzes event metadata via Isolation Forest; saves to SQLite if `save_to_db` is true (default).

---

## AI Threats & Machine Learning

### `GET /api/threats` *(Auth)*
Paginated threat archive with `search`, `severity`, and `category` filters.

### `GET /api/threats/:id` *(Auth)*
Detailed threat object with feature contributions and recommended action.

### `GET /api/ml/info` *(Auth)*
Returns active Isolation Forest metadata, hyperparameters, normal baseline stats, score calibration percentiles, and evaluation metrics.

### `POST /api/ml/predict` *(Auth)*
Runs real-time Isolation Forest inference without (or optionally with) DB persistence.
- **Request:**
```json
{
  "source_ip": "185.220.101.34",
  "dest_ip": "10.0.1.14",
  "source_port": 44910,
  "dest_port": 22,
  "protocol": "SSH",
  "packet_count": 340,
  "bytes_transferred": 62000,
  "duration_ms": 920,
  "failed_attempts": 34,
  "save_to_db": false
}
```

### `POST /api/ml/retrain` *(Admin)*
Retrains Isolation Forest on `ml/data/network_traffic_sample.csv`. Body: `{ "contamination": 0.14 }`.

---

## Alerts

### `GET /api/alerts` *(Auth)*
Query params: `page`, `per_page`, `severity`, `status`, `search`. Returns `items`, `counts`, `pagination`.

### `GET /api/alerts/:id` *(Auth)*
Detailed alert with joined threat explanation and feature contributions.

### `PATCH /api/alerts/:id` *(Auth)*
Updates alert status (`Open`, `Acknowledged`, `Resolved`).

### `POST /api/alerts/resolve-all` *(Auth)*
Marks all unresolved alerts (optionally filtered by `severity`) as `Resolved`.

---

## Incidents & Safe Simulated Responses

### `GET /api/incidents` *(Auth)*
Paginated list with `status`, `severity`, and `search` filters plus `counts` and `source_ip_blocked` flags.

### `GET /api/incidents/:id` *(Auth)*
Full incident record including linked `threat` and `response_actions` timeline.

### `POST /api/incidents` *(Auth)*
Creates a new incident from an alert/event or manually.

### `PATCH /api/incidents/:id` *(Auth)*
Updates `status` (`Open`, `Investigating`, `Contained`, `Resolved`) and `investigation_notes`.

### `POST /api/incidents/:id/actions` *(Auth)*
Records an approved simulated defensive action (`Simulate IP Block`, `Rate Limit Source`, `Isolate Host (Simulated)`, `Flag for Deep Packet Review`, `Increase Logging Verbosity`, `Unblock IP (Simulated)`). Never modifies real network rules.

### `POST /api/responses/simulate-block` *(Auth)*
Quick simulated block/unblock for a `target_ip` (`unblock: true|false`).

### `GET /api/responses` *(Auth)*
Returns response audit history and active `blocked_ips` list.

---

## Demo Monitoring & Scapy Diagnostics

### `GET /api/monitor/status` *(Auth)*
Returns `demo_monitor` thread state and safe `scapy` diagnostic info.

### `GET /api/monitor/scapy-status` *(Auth)*
Returns whether Scapy is installed, detected interface names, and privilege mode.

### `POST /api/monitor/start-demo` *(Auth)*
Starts background Demo Mode event generator (`interval_seconds`, `initial_burst`).

### `POST /api/monitor/stop-demo` *(Auth)*
Stops background Demo Mode event generator.

### `POST /api/monitor/generate-batch` *(Auth)*
Generates `count` (1–20) simulated `DEMO DATA` events (optional `scenario`).

---

## Reports & Exports

### `GET /api/reports/summary` *(Auth)*
Returns full executive report JSON with KPIs, severity breakdown, protocol/category summaries, top threat source IPs, incident history, and dynamically computed recommendations.

### `GET /api/reports/export/csv` *(Auth)*
Downloads RFC 4180 CSV file of all events with ML scores, explanations, and `DEMO DATA` labels.

### `GET /api/reports/export/pdf` *(Auth)*
Downloads a formatted executive PDF report built with ReportLab.

---

## Settings

### `GET /api/settings` *(Auth)*
Returns persisted `system_settings` dictionary plus Scapy & monitor status.

### `PUT /api/settings` *(Admin)*
Updates validated keys: `detection_sensitivity`, `demo_interval_seconds`, `auto_incident_high`, `demo_mode_enabled`, `organization_name`, `scapy_interface`.

### `POST /api/settings/reset-demo-data` *(Admin)*
Stops demo monitor, drops event/threat/alert/incident/response tables, and re-seeds 80 fresh ML-analyzed `DEMO DATA` events.
