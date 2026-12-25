"""Vyroxis backend configuration (Firebase Auth + Firestore Enterprise)."""

import json
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"
FIREBASE_CONFIG_PATH = BASE_DIR / "firebase-applet-config.json"


def load_firebase_config() -> dict:
    if FIREBASE_CONFIG_PATH.exists():
        return json.loads(FIREBASE_CONFIG_PATH.read_text(encoding="utf-8"))
    return {
        "projectId": os.environ.get("GOOGLE_CLOUD_PROJECT", ""),
        "firestoreDatabaseId": os.environ.get("FIRESTORE_DATABASE_ID", "vyroxis-db"),
    }


class Config:
    FIREBASE_CONFIG = load_firebase_config()
    FIREBASE_PROJECT_ID = FIREBASE_CONFIG.get("projectId") or os.environ.get("GOOGLE_CLOUD_PROJECT", "")
    FIRESTORE_DATABASE_ID = FIREBASE_CONFIG.get("firestoreDatabaseId") or os.environ.get("FIRESTORE_DATABASE_ID", "vyroxis-db")
    JSON_SORT_KEYS = False
    MAX_CONTENT_LENGTH = 5 * 1024 * 1024  # 5 MB upload cap
