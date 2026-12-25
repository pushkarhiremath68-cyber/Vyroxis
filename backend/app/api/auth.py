"""Authentication REST API endpoints."""

from datetime import datetime, timezone
from flask import Blueprint, g, jsonify, make_response, request
from app.db import get_db, row_to_dict
from app.utils.auth import auth_required, issue_token, revoke_token, verify_password

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    identifier = str(data.get("email") or data.get("username") or "").strip().lower()
    password = str(data.get("password") or "")

    if not identifier or not password:
        return jsonify({"error": "Email/username and password are required"}), 400

    db = get_db()
    user = row_to_dict(
        db.execute(
            "SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?",
            (identifier, identifier),
        ).fetchone()
    )

    if not user or not user["is_active"] or not verify_password(user["password_hash"], password):
        return jsonify({"error": "Invalid credentials. Check your email and password."}), 401

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    db.execute("UPDATE users SET last_login = ? WHERE id = ?", (now_iso, user["id"]))
    db.commit()

    public_user = {
        "id": user["id"],
        "username": user["username"],
        "email": user["email"],
        "full_name": user["full_name"],
        "role": user["role"],
        "last_login": now_iso,
    }
    token = issue_token(public_user)

    resp = make_response(jsonify({"token": token, "user": public_user}), 200)
    resp.set_cookie(
        "vyroxis_token",
        token,
        httponly=True,
        samesite="Lax",
        max_age=60 * 60 * 12,
    )
    return resp


@auth_bp.route("/logout", methods=["POST"])
@auth_required
def logout():
    revoke_token(getattr(g, "auth_token", ""))
    resp = make_response(jsonify({"message": "Logged out successfully"}), 200)
    resp.delete_cookie("vyroxis_token")
    return resp


@auth_bp.route("/me", methods=["GET"])
@auth_required
def me():
    return jsonify({"user": g.current_user}), 200
