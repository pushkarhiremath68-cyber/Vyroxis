"""Authentication, password hashing, and token authorization helpers."""

from functools import wraps
import threading
from flask import current_app, g, jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash
from app.db import get_db, row_to_dict

# In-memory revoked token set (cleared on restart; works for logout revocation in demo/single-node deployments)
_revoked_tokens: set[str] = set()
_revoked_lock = threading.Lock()


def hash_password(password: str) -> str:
    return generate_password_hash(password, method="pbkdf2:sha256:260000")


def verify_password(password_hash: str, password: str) -> bool:
    return check_password_hash(password_hash, password)


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="vyroxis-auth-v1")


def issue_token(user: dict) -> str:
    payload = {
        "uid": user["id"],
        "username": user["username"],
        "role": user["role"],
    }
    return _serializer().dumps(payload)


def revoke_token(token: str) -> None:
    if not token:
        return
    with _revoked_lock:
        _revoked_tokens.add(token)


def extract_token() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    cookie_token = request.cookies.get("vyroxis_token")
    if cookie_token:
        return cookie_token.strip()
    return None


def decode_token(token: str) -> dict | None:
    if not token:
        return None
    with _revoked_lock:
        if token in _revoked_tokens:
            return None
    try:
        data = _serializer().loads(token, max_age=current_app.config["TOKEN_EXPIRY_SECONDS"])
        return data
    except (SignatureExpired, BadSignature):
        return None


def auth_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        token = extract_token()
        payload = decode_token(token) if token else None
        if not payload:
            return jsonify({"error": "Authentication required", "code": "UNAUTHORIZED"}), 401
        db = get_db()
        user = row_to_dict(
            db.execute(
                "SELECT id, username, email, full_name, role, is_active, created_at, last_login FROM users WHERE id = ?",
                (payload["uid"],),
            ).fetchone()
        )
        if not user or not user["is_active"]:
            return jsonify({"error": "Invalid or inactive account", "code": "UNAUTHORIZED"}), 401
        g.current_user = user
        g.auth_token = token
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    @auth_required
    def wrapper(*args, **kwargs):
        if g.current_user.get("role") != "admin":
            return jsonify({"error": "Administrator privileges required", "code": "FORBIDDEN"}), 403
        return fn(*args, **kwargs)

    return wrapper
