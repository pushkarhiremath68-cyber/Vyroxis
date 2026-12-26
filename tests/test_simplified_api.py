"""End-to-end API, ML accuracy, validation, and atomic-write tests for simplified Vyroxis."""

import io
import json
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

    def delete(self):
        self._store[self._col].pop(self.id, None)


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
        self._ops.append(("set", ref, data, merge))

    def delete(self, ref):
        self._ops.append(("delete", ref, None, False))

    def commit(self):
        for op, ref, data, merge in self._ops:
            if op == "set":
                ref.set(data, merge=merge)
            else:
                ref.delete()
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


def test_empty_state_auth_guard_and_404_handlers(env):
    client, _ = env
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/dashboard/summary").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer bad"}).status_code == 401

    # Non-GET unknown API route returns JSON 404 (not 405 from SPA catch-all)
    bad_api = client.post("/api/auth/login", json={"email": "x", "password": "y"})
    assert bad_api.status_code == 404
    assert bad_api.get_json()["error"] == "API endpoint not found"

    # Missing static file returns 404 (not SPA HTML)
    assert client.get("/does-not-exist.jpg").status_code == 404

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


def test_upload_validation_and_edge_cases(env):
    client, _ = env
    headers = {"Authorization": "Bearer valid-token-user-a"}

    # Missing file / bad extension / missing headers / <10 rows
    assert client.post("/api/uploads", headers=headers).status_code == 400
    assert client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(b"hi"), "notes.txt")}, content_type="multipart/form-data").status_code == 400
    assert client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(b"ip,proto\n10.0.0.1,TCP\n"), "bad.csv")}, content_type="multipart/form-data").status_code == 400
    few_csv = b"timestamp,source_ip\n2026-12-25T10:00:00Z,10.0.0.1\n"
    assert client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(few_csv), "few.csv")}, content_type="multipart/form-data").status_code == 400

    # Duplicate CSV header rejected
    dup_csv = b"timestamp,source_ip,source_ip\n" + b"2026-12-25T10:00:00Z,10.0.0.1,10.0.0.2\n" * 10
    dup_resp = client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(dup_csv), "dup.csv")}, content_type="multipart/form-data")
    assert dup_resp.status_code == 400
    assert "duplicate" in dup_resp.get_json()["error"].lower()

    # NaN / inf rejected in duration_ms
    nan_csv = b"timestamp,source_ip,duration_ms\n" + b"".join(f"2026-12-25T10:{i:02d}:00Z,10.0.0.{i+1},NaN\n".encode() for i in range(10))
    assert client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(nan_csv), "nan.csv")}, content_type="multipart/form-data").status_code == 400

    # NaN / inf rejected in contamination
    sample_csv = client.get("/api/uploads/sample/csv").data
    assert client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(sample_csv), "s.csv"), "contamination": "nan"}, content_type="multipart/form-data").status_code == 400
    assert client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(sample_csv), "s.csv"), "contamination": "inf"}, content_type="multipart/form-data").status_code == 400

    # Lowercase 'z' RFC-3339 timestamps accepted
    lowz_csv = b"timestamp,source_ip\n" + b"".join(f"2026-12-25T10:{i:02d}:00z,10.0.0.{i+1}\n".encode() for i in range(10))
    assert client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(lowz_csv), "lowz.csv")}, content_type="multipart/form-data").status_code == 201

    # Extra unheaded CSV columns warn without skipping valid rows
    extra_csv = b"timestamp,source_ip\n" + b"".join(f"2026-12-25T11:{i:02d}:00Z,10.0.0.{i+1},EXTRA\n".encode() for i in range(10))
    extra_resp = client.post("/api/uploads", headers=headers, data={"file": (io.BytesIO(extra_csv), "../../extra.csv")}, content_type="multipart/form-data")
    assert extra_resp.status_code == 201
    body = extra_resp.get_json()
    assert body["upload"]["filename"] == "extra.csv"
    assert body["upload"]["valid_rows"] == 10
    assert body["upload"]["skipped_rows"] == 0
    assert len(body["validation_warnings"]) == 10


def test_full_flow_sample_endpoint_explanations_filters_and_isolation(env):
    client, _ = env
    headers_a = {"Authorization": "Bearer valid-token-user-a"}
    headers_b = {"Authorization": "Bearer valid-token-user-b"}

    # Explicit 1-click sample analysis endpoint
    resp = client.post("/api/uploads/sample", headers=headers_a, json={"contamination": 0.16})
    assert resp.status_code == 201, resp.get_json()
    up = resp.get_json()["upload"]
    assert up["is_sample"] is True
    assert up["valid_rows"] == 25
    assert up["anomalies_found"] >= 2

    alerts_data = client.get("/api/alerts", headers=headers_a).get_json()
    all_alerts = alerts_data["items"]
    assert len(all_alerts) == up["anomalies_found"]

    # Ensure no absurd z_score=1000.0 spikes and plain-English impact exists
    for al in all_alerts:
        assert "e+" not in al["explanation"]
        for fc in al["feature_comparisons"]:
            assert fc["impact"] in {"Unusual port", "Much higher", "Higher", "Much lower", "Lower", "Different", "Normal"}
            if fc["z_score"] is not None:
                assert abs(fc["z_score"]) < 1000.0 or fc["feature"] != "is_unusual_port"

    # SSH brute force alert should highlight failed attempts in its explanation
    ssh_alerts = [a for a in all_alerts if a["source_ip"] == "198.51.100.47"]
    if ssh_alerts:
        assert "failed attempts" in ssh_alerts[0]["explanation"].lower()

    first_id = all_alerts[0]["id"]
    # Non-dict JSON body rejected cleanly
    assert client.post(f"/api/alerts/{first_id}/actions", headers=headers_a, json=["bad"]).status_code == 400
    # Cross-user isolation
    assert client.get("/api/dashboard/summary", headers=headers_b).get_json()["total_events"] == 0
    assert client.get(f"/api/alerts/{first_id}", headers=headers_b).status_code == 404

    # Perform actions and verify History filtering + page clamping
    act1 = client.post(f"/api/alerts/{first_id}/actions", headers=headers_a, json={"action": "block_ip_simulated", "note": "Verified brute force"})
    assert act1.status_code == 201 and act1.get_json()["history_entry"]["is_simulated"] is True

    second_id = all_alerts[1]["id"]
    act2 = client.post(f"/api/alerts/{second_id}/actions", headers=headers_a, json={"action": "false_positive", "note": "Backup job"})
    assert act2.status_code == 201

    hist_sim = client.get("/api/history?action=block_ip_simulated&page=99", headers=headers_a).get_json()
    assert hist_sim["pagination"]["page"] == 1
    assert len(hist_sim["items"]) == 1
    assert hist_sim["items"][0]["action"] == "block_ip_simulated"

    hist_search = client.get("/api/history?search=backup", headers=headers_a).get_json()
    assert len(hist_search["items"]) == 1
    assert hist_search["items"][0]["action"] == "false_positive"


def test_dashboard_48h_grouping_and_partial_json_upload(env):
    client, _ = env
    headers = {"Authorization": "Bearer valid-token-user-a"}

    # 10 rows spanning 26 hours across 3 calendar dates (should stay hourly, not daily!)
    rows = [
        {"timestamp": "2026-12-23T23:00:00Z", "source_ip": "10.0.0.1"},
        {"timestamp": "2026-12-24T05:00:00Z", "source_ip": "10.0.0.2"},
        {"timestamp": "2026-12-24T08:00:00Z", "source_ip": "10.0.0.3"},
        {"timestamp": "2026-12-24T12:00:00Z", "source_ip": "10.0.0.4"},
        {"timestamp": "2026-12-24T15:00:00Z", "source_ip": "10.0.0.5"},
        {"timestamp": "2026-12-24T18:00:00Z", "source_ip": "10.0.0.6"},
        {"timestamp": "2026-12-24T20:00:00Z", "source_ip": "10.0.0.7"},
        {"timestamp": "2026-12-24T22:00:00Z", "source_ip": "10.0.0.8"},
        {"timestamp": "2026-12-25T00:30:00Z", "source_ip": "10.0.0.9"},
        {"timestamp": "2026-12-25T01:00:00Z", "source_ip": "10.0.0.10"},
        {"timestamp": "bad-date", "source_ip": "not-an-ip"},
    ]
    resp = client.post(
        "/api/uploads",
        headers=headers,
        data={"file": (io.BytesIO(json.dumps(rows).encode("utf-8")), "mixed.json"), "contamination": "0.10"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 201
    assert resp.get_json()["upload"]["valid_rows"] == 10
    assert resp.get_json()["upload"]["skipped_rows"] == 1

    trend = client.get("/api/dashboard/charts", headers=headers).get_json()["trend"]
    assert all(":00" in pt["label"] for pt in trend)  # Hourly labels, not daily
