"""Firebase Auth session endpoints (no fake or seeded data)."""

from flask import Blueprint, g, jsonify
from app.utils.auth import auth_required

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@auth_bp.route("/me", methods=["GET"])
@auth_required
def me():
    return jsonify({"user": g.current_user}), 200


@auth_bp.route("/logout", methods=["POST"])
@auth_required
def logout():
    return jsonify({"message": "Signed out"}), 200
