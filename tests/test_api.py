"""Pytest suite covering Vyroxis auth, ML detector, events, alerts, incidents, monitor, and reports."""

from pathlib import Path
import sys
import pytest

BASE_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = str(BASE_DIR / "backend")
DB_DIR = str(BASE_DIR / "database")
for p in (BACKEND_DIR, DB_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from app import create_app  # noqa: E402
from init_db import initialize_database  # noqa: E402


@pytest.fixture()
def client(tmp_path):
    test_db = tmp_path / "test_vyroxis.db"
    initialize_database(db_path=test_db, reset=True)
    app = create_app({"TESTING": True, "DATABASE_PATH": str(test_db)})
    with app.test_client() as c:
        yield c


def _login(client, email="admin@vyroxis.local", password="Admin@12345"):
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.get_json()
    token = resp.get_json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_and_auth_protection(client):
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/dashboard/summary").status_code == 401
    bad = client.post("/api/auth/login", json={"email": "admin@vyroxis.local", "password": "wrong"})
    assert bad.status_code == 401

    headers = _login(client)
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.get_json()["user"]["role"] == "admin"


def test_logout_revokes_token(client):
    headers = _login(client)
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_dashboard_and_charts(client):
    headers = _login(client)
    summary = client.get("/api/dashboard/summary", headers=headers)
    assert summary.status_code == 200
    data = summary.get_json()
    assert data["kpis"]["total_events"] >= 80
    assert data["kpis"]["threats_detected"] > 0
    assert data["data_label"] == "DEMO DATA"

    charts = client.get("/api/dashboard/charts", headers=headers)
    assert charts.status_code == 200
    cdata = charts.get_json()
    assert len(cdata["timeline"]) > 0
    assert len(cdata["protocols"]) > 0


def test_ml_predict_validation_and_inference(client):
    headers = _login(client)
    bad = client.post("/api/ml/predict", headers=headers, json={"source_ip": "not-an-ip", "dest_ip": "10.0.1.1"})
    assert bad.status_code == 400

    # Normal HTTPS flow
    normal = client.post("/api/ml/predict", headers=headers, json={
        "source_ip": "10.0.1.15", "dest_ip": "8.8.8.8", "source_port": 52000,
        "dest_port": 443, "protocol": "HTTPS", "packet_count": 20,
        "bytes_transferred": 11000, "duration_ms": 380, "failed_attempts": 0,
    })
    assert normal.status_code == 200
    assert normal.get_json()["prediction"]["risk_level"] == "Low"

    # Brute-force / critical attack flow
    attack = client.post("/api/ml/predict", headers=headers, json={
        "source_ip": "185.220.101.34", "dest_ip": "10.0.1.10", "source_port": 44120,
        "dest_port": 22, "protocol": "SSH", "packet_count": 420,
        "bytes_transferred": 85000, "duration_ms": 950, "failed_attempts": 38,
        "save_to_db": True,
    })
    assert attack.status_code == 200
    pred = attack.get_json()["prediction"]
    assert pred["is_anomaly"] is True
    assert pred["risk_level"] in ("High", "Critical")
    assert len(pred["feature_contributions"]) > 0
    assert attack.get_json()["saved"]["threat_id"] is not None


def test_events_filter_alerts_incidents_and_block(client):
    headers = _login(client)
    events = client.get("/api/events?per_page=10&page=1", headers=headers)
    assert events.status_code == 200
    assert len(events.get_json()["items"]) == 10

    # Resolve an alert
    alerts = client.get("/api/alerts?status=Open", headers=headers).get_json()["items"]
    assert len(alerts) > 0
    aid = alerts[0]["id"]
    res = client.patch(f"/api/alerts/{aid}", headers=headers, json={"status": "Resolved"})
    assert res.status_code == 200
    assert res.get_json()["alert"]["status"] == "Resolved"

    # Incident lifecycle + simulated IP block
    incidents = client.get("/api/incidents", headers=headers).get_json()["items"]
    assert len(incidents) > 0
    iid = incidents[0]["id"]
    upd = client.patch(f"/api/incidents/{iid}", headers=headers, json={"status": "Investigating", "investigation_notes": "Checking logs"})
    assert upd.status_code == 200

    act = client.post(f"/api/incidents/{iid}/actions", headers=headers, json={
        "action_type": "Simulate IP Block", "target_ip": "198.51.100.77", "notes": "Test block"
    })
    assert act.status_code == 201
    assert act.get_json()["action"]["is_simulated"] == 1

    # Demo batch generation
    batch = client.post("/api/monitor/generate-batch", headers=headers, json={"count": 4})
    assert batch.status_code == 201
    assert len(batch.get_json()["events"]) == 4


def test_reports_csv_and_pdf_exports(client):
    headers = _login(client)
    summary = client.get("/api/reports/summary", headers=headers)
    assert summary.status_code == 200
    assert len(summary.get_json()["recommendations"]) > 0

    csv_resp = client.get("/api/reports/export/csv", headers=headers)
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.content_type
    assert b"DEMO DATA" in csv_resp.data

    pdf_resp = client.get("/api/reports/export/pdf", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.content_type == "application/pdf"
    assert pdf_resp.data.startswith(b"%PDF")


def test_settings_rbac(client):
    analyst_headers = _login(client, "analyst@vyroxis.local", "Analyst@123")
    assert client.get("/api/settings", headers=analyst_headers).status_code == 200
    assert client.put("/api/settings", headers=analyst_headers, json={"detection_sensitivity": 0.02}).status_code == 403

    admin_headers = _login(client)
    upd = client.put("/api/settings", headers=admin_headers, json={"detection_sensitivity": 0.02, "demo_interval_seconds": 3.0})
    assert upd.status_code == 200
    assert upd.get_json()["settings"]["detection_sensitivity"] == "0.02"
