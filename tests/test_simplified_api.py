"""End-to-end API flow tests for simplified Vyroxis (upload, detect, dashboard, alerts, actions, history)."""

import io
from pathlib import Path
import sys
import uuid
import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = str(ROOT_DIR / "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app  # noqa: E402
import app.utils.auth as auth_mod  # noqa: E402
import app.firestore_db as fs_mod  # noqa: E402
import app.api.uploads as uploads_mod  # noqa: E402
import app.api.alerts as alerts_mod  # noqa: E402
import app.api.dashboard as dash_mod  # noqa: E402
import app.api.history as hist_mod  # noqa: E402


class _FakeDocSnap:
    def __init__(self, doc_id, data):
        self.id = doc_id
        self._data = data
        self.exists = data is not None

    def to_dict(self):
        return dict(self._data) if self._data is not None else {}


class _FakeDocRef:
    def __init__(self, store, col, doc_id):
        self._store = store
        self._col = col
        self.id = doc_id

    def get(self):
        return _FakeDocSnap(self.id, self._store[self._col].get(self.id))

    def set(self, data, merge=False):
        if merge and self.id in self._store[self._col]:
            merged = dict(self._store[self._col][self.id])
            merged.update(data)
            self._store[self._col][self.id] = merged
        else:
            self._store[self._col][self.id] = dict(data)


class _FakeQuery:
    def __init__(self, store, col, field, value):
        self._store = store
        self._col = col
        self._field = field
        self._value = value

    def stream(self):
        return [
            _FakeDocSnap(did, data)
            for did, data in self._store[self._col].items()
            if data.get(self._field) == self._value
        ]


class _FakeBatch:
    def __init__(self):
        self._ops = []

    def set(self, ref, data, merge=False):
        self._ops.append((ref, data, merge))

    def commit(self):
        for ref, data, merge in self._ops:
            ref.set(data, merge=merge)
        self._ops.clear()


class _FakeCollection:
    def __init__(self, store, col):
        self._store = store
        self._col = col

    def document(self, doc_id=None):
        return _FakeDocRef(self._store, self._col, doc_id or uuid.uuid4().hex)

    def where(self, field, op, value):
        assert op == "=="
        return _FakeQuery(self._store, self._col, field, value)


class _FakeFirestore:
    """In-memory Firestore double scoped to unit tests only."""

    def __init__(self):
        self._store = {
            "users": {},
            "uploads": {},
            "events": {},
            "alerts": {},
            "action_history": {},
        }

    def collection(self, name):
        self._store.setdefault(name, {})
        return _FakeCollection(self._store, name)

    def batch(self):
        return _FakeBatch()


@pytest.fixture()
def env(monkeypatch):
    fake_db = _FakeFirestore()

    def _fake_verify(token, check_revoked=False):
        if token == "valid-token-user-a":
            return {"uid": "uid-user-a", "email": "alice@example.com", "name": "Alice"}
        if token == "valid-token-user-b":
            return {"uid": "uid-user-b", "email": "bob@example.com", "name": "Bob"}
        raise ValueError("Invalid token")

    monkeypatch.setattr(fs_mod, "get_fs", lambda: fake_db)
    monkeypatch.setattr(fs_mod, "ensure_firebase_app", lambda: None)
    monkeypatch.setattr(auth_mod, "get_fs", lambda: fake_db)
    monkeypatch.setattr(auth_mod, "ensure_firebase_app", lambda: None)
    monkeypatch.setattr(auth_mod.fb_auth, "verify_id_token", _fake_verify)
    monkeypatch.setattr(uploads_mod, "get_fs", lambda: fake_db)
    monkeypatch.setattr(alerts_mod, "get_fs", lambda: fake_db)

    app = create_app({"TESTING": True})
    with app.test_client() as client:
        yield client, fake_db


def test_empty_state_and_auth_guard(env):
    client, _ = env
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/dashboard/summary").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer bad"}).status_code == 401

    headers = {"Authorization": "Bearer valid-token-user-a"}
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.get_json()["user"]["email"] == "alice@example.com"

    # Zero fake/seeded data on fresh login
    summary = client.get("/api/dashboard/summary", headers=headers).get_json()
    assert summary == {"total_events": 0, "anomalies": 0, "open_alerts": 0}
    assert client.get("/api/dashboard/charts", headers=headers).get_json() == {"trend": []}
    assert client.get("/api/alerts", headers=headers).get_json()["items"] == []
    assert client.get("/api/history", headers=headers).get_json()["items"] == []


def test_upload_validation_errors(env):
    client, _ = env
    headers = {"Authorization": "Bearer valid-token-user-a"}

    # Missing file
    assert client.post("/api/uploads", headers=headers).status_code == 400

    # Unsupported extension
    bad_ext = client.post(
        "/api/uploads",
        headers=headers,
        data={"file": (io.BytesIO(b"hello"), "notes.txt")},
        content_type="multipart/form-data",
    )
    assert bad_ext.status_code == 400

    # Missing required columns
    bad_csv = client.post(
        "/api/uploads",
        headers=headers,
        data={"file": (io.BytesIO(b"ip,proto\n10.0.0.1,TCP\n"), "bad.csv")},
        content_type="multipart/form-data",
    )
    assert bad_csv.status_code == 400
    assert "missing required column" in bad_csv.get_json()["error"].lower()

    # Too few valid rows (< 10)
    few_csv = b"timestamp,source_ip\n2026-12-25T10:00:00Z,10.0.0.1\n2026-12-25T10:01:00Z,10.0.0.2\n"
    too_few = client.post(
        "/api/uploads",
        headers=headers,
        data={"file": (io.BytesIO(few_csv), "few.csv")},
        content_type="multipart/form-data",
    )
    assert too_few.status_code == 400
    assert "at least 10" in too_few.get_json()["error"].lower()


def test_full_flow_sample_upload_detect_act_history_and_isolation(env):
    client, _ = env
    headers_a = {"Authorization": "Bearer valid-token-user-a"}
    headers_b = {"Authorization": "Bearer valid-token-user-b"}

    # Download sample CSV and JSON explicitly
    csv_sample = client.get("/api/uploads/sample/csv")
    assert csv_sample.status_code == 200
    assert b"source_ip" in csv_sample.data

    json_sample = client.get("/api/uploads/sample/json")
    assert json_sample.status_code == 200
    assert b"198.51.100.47" in json_sample.data

    # Upload sample CSV with real Isolation Forest detection
    resp = client.post(
        "/api/uploads",
        headers=headers_a,
        data={"file": (io.BytesIO(csv_sample.data), "vyroxis_sample_logs.csv"), "contamination": "0.16"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 201, resp.get_json()
    up = resp.get_json()["upload"]
    assert up["valid_rows"] == 25
    assert up["anomalies_found"] >= 2

    # Upload list persisted
    uploads_list = client.get("/api/uploads", headers=headers_a).get_json()["items"]
    assert len(uploads_list) == 1

    # Dashboard reflects real uploaded counts and single trend series
    summary = client.get("/api/dashboard/summary", headers=headers_a).get_json()
    assert summary["total_events"] == 25
    assert summary["anomalies"] == up["anomalies_found"]
    assert summary["open_alerts"] == up["anomalies_found"]

    trend = client.get("/api/dashboard/charts", headers=headers_a).get_json()["trend"]
    assert len(trend) >= 1
    assert sum(b["total"] for b in trend) == 25

    # Alerts list + filter + detail explanation
    alerts_data = client.get("/api/alerts", headers=headers_a).get_json()
    assert len(alerts_data["items"]) == up["anomalies_found"]
    first_alert_id = alerts_data["items"][0]["id"]

    detail = client.get(f"/api/alerts/{first_alert_id}", headers=headers_a).get_json()
    assert "Isolation Forest" in detail["explanation"]
    assert len(detail["feature_comparisons"]) > 0
    assert "normal_mean" in detail["feature_comparisons"][0]

    # Cross-user isolation: user B cannot see user A's dashboard or alerts
    assert client.get("/api/dashboard/summary", headers=headers_b).get_json()["total_events"] == 0
    assert client.get(f"/api/alerts/{first_alert_id}", headers=headers_b).status_code == 404

    # Actions: Block IP (Simulated), Resolve, False positive
    act1 = client.post(
        f"/api/alerts/{first_alert_id}/actions",
        headers=headers_a,
        json={"action": "block_ip_simulated", "note": "Demo block test"},
    )
    assert act1.status_code == 201
    assert act1.get_json()["alert"]["status"] == "Blocked (Simulated)"
    assert act1.get_json()["history_entry"]["is_simulated"] is True

    act2 = client.post(
        f"/api/alerts/{first_alert_id}/actions",
        headers=headers_a,
        json={"action": "resolve"},
    )
    assert act2.status_code == 201
    assert act2.get_json()["alert"]["status"] == "Resolved"

    if len(alerts_data["items"]) >= 2:
        second_id = alerts_data["items"][1]["id"]
        act3 = client.post(
            f"/api/alerts/{second_id}/actions",
            headers=headers_a,
            json={"action": "false_positive"},
        )
        assert act3.status_code == 201
        assert act3.get_json()["alert"]["status"] == "False Positive"

    # History contains all recorded actions
    hist = client.get("/api/history", headers=headers_a).get_json()["items"]
    assert len(hist) >= 2
    assert any(h["action"] == "block_ip_simulated" and h["is_simulated"] for h in hist)

    # Filter alerts by status=Resolved
    resolved_only = client.get("/api/alerts?status=Resolved", headers=headers_a).get_json()["items"]
    assert len(resolved_only) == 1
    assert resolved_only[0]["id"] == first_alert_id


def test_json_upload_with_partial_invalid_rows(env):
    client, _ = env
    headers = {"Authorization": "Bearer valid-token-user-a"}
    json_sample = client.get("/api/uploads/sample/json").get_json()
    json_sample.append({"timestamp": "bad-date", "source_ip": "not-an-ip"})

    import json as _json
    resp = client.post(
        "/api/uploads",
        headers=headers,
        data={"file": (io.BytesIO(_json.dumps(json_sample).encode("utf-8")), "mixed.json"), "contamination": "0.12"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 201
    body = resp.get_json()
    assert body["upload"]["valid_rows"] == 25
    assert body["upload"]["skipped_rows"] == 1
    assert len(body["validation_errors"]) == 1
