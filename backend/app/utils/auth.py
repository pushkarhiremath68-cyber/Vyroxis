"""Firebase Auth ID Token verification for Vyroxis Flask API."""

from functools import wraps
from firebase_admin import auth as fb_auth
from flask import g, jsonify, request
from app.firestore_db import ensure_firebase_app, get_fs, utc_now_iso


def extract_bearer_token() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        return token or None
    return None


def _upsert_user_profile(decoded: dict) -> dict:
    db = get_fs()
    uid = str(decoded.get("uid", ""))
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
    return {**profile, "id": uid}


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
        g.current_user = _upsert_user_profile(decoded)
        return fn(*args, **kwargs)

    return wrapper
