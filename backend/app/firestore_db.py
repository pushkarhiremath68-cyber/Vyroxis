"""Firestore Enterprise database helpers for Vyroxis (strict ownerId isolation + atomic writes)."""

from datetime import datetime, timezone
import threading
from typing import Any
import firebase_admin
from flask import current_app
from google.cloud import firestore as gcp_firestore

_init_lock = threading.Lock()
_firestore_client: gcp_firestore.Client | None = None


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ensure_firebase_app():
    with _init_lock:
        if not firebase_admin._apps:
            project_id = current_app.config.get("FIREBASE_PROJECT_ID") or None
            options = {"projectId": project_id} if project_id else None
            firebase_admin.initialize_app(options=options)
    return firebase_admin.get_app()


def get_fs() -> gcp_firestore.Client:
    """Return a singleton Firestore client bound to the named Enterprise database."""
    global _firestore_client
    if _firestore_client is None:
        ensure_firebase_app()
        with _init_lock:
            if _firestore_client is None:
                project_id = current_app.config.get("FIREBASE_PROJECT_ID")
                database_id = current_app.config.get("FIRESTORE_DATABASE_ID", "vyroxis-db")
                _firestore_client = gcp_firestore.Client(project=project_id, database=database_id)
    return _firestore_client


def list_owner_docs(collection_name: str, owner_id: str) -> list[dict[str, Any]]:
    docs = get_fs().collection(collection_name).where("ownerId", "==", owner_id).stream()
    items: list[dict[str, Any]] = []
    for d in docs:
        data = d.to_dict() or {}
        data["id"] = d.id
        items.append(data)
    return items


def get_owner_doc(collection_name: str, doc_id: str, owner_id: str) -> dict[str, Any] | None:
    snap = get_fs().collection(collection_name).document(doc_id).get()
    if not snap.exists:
        return None
    data = snap.to_dict() or {}
    if data.get("ownerId") != owner_id:
        return None
    data["id"] = snap.id
    return data


def commit_writes_atomic(db: Any, operations: list[tuple[Any, dict[str, Any], bool]]) -> None:
    """Commit all (ref, data, merge) ops atomically when <= 450, else batched with best-effort rollback."""
    if not operations:
        return
    if len(operations) <= 450:
        batch = db.batch()
        for ref, data, merge in operations:
            batch.set(ref, data, merge=merge)
        batch.commit()
        return

    committed_refs: list[Any] = []
    try:
        for i in range(0, len(operations), 400):
            chunk = operations[i : i + 400]
            batch = db.batch()
            for ref, data, merge in chunk:
                batch.set(ref, data, merge=merge)
            batch.commit()
            committed_refs.extend(ref for ref, _, _ in chunk)
    except Exception:
        # Best-effort cleanup of already-written docs so partial uploads don't leave orphaned rows
        for i in range(0, len(committed_refs), 400):
            cleanup = db.batch()
            for ref in committed_refs[i : i + 400]:
                if hasattr(cleanup, "delete"):
                    cleanup.delete(ref)
            try:
                cleanup.commit()
            except Exception:
                pass
        raise


def write_batch_docs(collection_name: str, docs: list[dict[str, Any]]) -> list[str]:
    """Persist multiple documents in Firestore batches of <= 400 and return their IDs."""
    db = get_fs()
    ids: list[str] = []
    for i in range(0, len(docs), 400):
        batch = db.batch()
        for doc in docs[i : i + 400]:
            ref = db.collection(collection_name).document()
            batch.set(ref, doc)
            ids.append(ref.id)
        batch.commit()
    return ids


__all__ = [
    "utc_now_iso",
    "ensure_firebase_app",
    "get_fs",
    "list_owner_docs",
    "get_owner_doc",
    "commit_writes_atomic",
    "write_batch_docs",
]
