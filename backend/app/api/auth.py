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


@auth_bp.route("/account", methods=["PUT"])
@auth_required
def update_account():
    import re

    data = request.get_json(silent=True) or {}
    full_name = str(data.get("full_name", "")).strip()
    email = str(data.get("email", "")).strip().lower()

    if len(full_name) < 2 or len(full_name) > 80:
        return jsonify({"error": "Full name must be between 2 and 80 characters."}), 400
    if not email or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return jsonify({"error": "Please provide a valid email address."}), 400

    db = get_db()
    uid = g.current_user["id"]
    conflict = db.execute(
        "SELECT id FROM users WHERE LOWER(email) = ? AND id != ?",
        (email, uid),
    ).fetchone()
    if conflict:
        return jsonify({"error": "That email address is already in use."}), 409

    db.execute(
        "UPDATE users SET full_name = ?, email = ? WHERE id = ?",
        (full_name, email, uid),
    )
    db.commit()

    updated = row_to_dict(
        db.execute(
            "SELECT id, username, email, full_name, role, last_login FROM users WHERE id = ?",
            (uid,),
        ).fetchone()
    )
    return jsonify({"message": "Account information updated.", "user": updated}), 200


@auth_bp.route("/change-password", methods=["POST"])
@auth_required
def change_password():
    from app.utils.auth import hash_password

    data = request.get_json(silent=True) or {}
    current_password = str(data.get("current_password") or "")
    new_password = str(data.get("new_password") or "")
    confirm_password = str(data.get("confirm_password") or "")

    if not current_password or not new_password:
        return jsonify({"error": "Current password and new password are required."}), 400
    if len(new_password) < 8:
        return jsonify({"error": "New password must be at least 8 characters long."}), 400
    if confirm_password and new_password != confirm_password:
        return jsonify({"error": "New password and confirmation do not match."}), 400

    db = get_db()
    uid = g.current_user["id"]
    user = row_to_dict(db.execute("SELECT id, password_hash FROM users WHERE id = ?", (uid,)).fetchone())
    if not user or not verify_password(user["password_hash"], current_password):
        return jsonify({"error": "Current password is incorrect."}), 401

    db.execute(
        "UPDATE users SET password_hash = ? WHERE id = ?",
        (hash_password(new_password), uid),
    )
    db.commit()
    return jsonify({"message": "Password changed successfully."}), 200
