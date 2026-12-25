"""Vyroxis Backend Configuration."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]  # /home/antigravity/vyroxis
DATABASE_PATH = Path(os.environ.get("VYROXIS_DB_PATH", str(BASE_DIR / "database" / "vyroxis.db")))
SCHEMA_PATH = BASE_DIR / "database" / "schema.sql"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"


class Config:
    SECRET_KEY = os.environ.get("VYROXIS_SECRET_KEY", "vyroxis-dev-secret-change-in-production-2026")
    TOKEN_EXPIRY_SECONDS = int(os.environ.get("VYROXIS_TOKEN_EXPIRY", 60 * 60 * 12))  # 12 hours
    DATABASE_PATH = str(DATABASE_PATH)
    SCHEMA_PATH = str(SCHEMA_PATH)
    JSON_SORT_KEYS = False
    MAX_CONTENT_LENGTH = 4 * 1024 * 1024  # 4 MB max request body
    CORS_ORIGINS = os.environ.get("VYROXIS_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5000,http://127.0.0.1:5000").split(",")
