"""Firebase Auth ID Token verification for Vyroxis Flask API."""

from functools import wraps
import threading
import time
from firebase_admin import auth as fb_auth
from flask import g, jsonify, request
from app.firestore_db import ensure_firebase_app, get_fs, utc_now_iso

_PROFILE_CACHE_TTL_SEC = 600
_cache_lock = threading.Lock()
_profile_cache: dict[tuple[int, str], tuple[float, dict]] = {}


def extract_bearer_token() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        return token or None
    return None


def _upsert_user_profile(decoded: dict, force_sync: bool = False) -> dict:
    db = get_fs()
    uid = str(decoded.get("uid", ""))
    cache_key = (id(db), uid)
    now_ts = time.monotonic()

    if not force_sync:
        with _cache_lock:
            cached = _profile_cache.get(cache_key)
            if cached and (now_ts - cached[0]) < _PROFILE_CACHE_TTL_SEC:
                return dict(cached[1])

    email = str(decoded.get("email", "") or "")
    name = str(decoded.get("name") or (email.split("@")[0] if email else "Operator"))
    photo_url = str(decoded.get("picture") or "")
    now_iso = utc_now_iso()

    ref = db.collection("users").document(uid)
    snap = ref.get()
    if snap.exists:
        existing = snap.to_dict() or {}
        created_at = existing.get("created_at", now_iso)
    else:
        created_at = now_iso

    profile = {
        "uid": uid,
        "email": email,
        "full_name": name,
        "photo_url": photo_url,
        "created_at": created_at,
        "last_login": now_iso,
    }
    ref.set(profile, merge=True)
    result = {**profile, "id": uid}
    with _cache_lock:
        _profile_cache[cache_key] = (now_ts, result)
    return dict(result)


def auth_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        token = extract_bearer_token()
        if not token:
            return jsonify({"error": "Authentication required", "code": "UNAUTHORIZED"}), 401
        ensure_firebase_app()
        try:
            decoded = fb_auth.verify_id_token(token, check_revoked=False)
        except Exception:
            return jsonify({"error": "Invalid or expired sign-in token", "code": "UNAUTHORIZED"}), 401
        uid = decoded.get("uid")
        if not uid:
            return jsonify({"error": "Invalid authentication token", "code": "UNAUTHORIZED"}), 401
        force_sync = request.path == "/api/auth/me"
        g.current_user = _upsert_user_profile(decoded, force_sync=force_sync)
        return fn(*args, **kwargs)

    return wrapper
