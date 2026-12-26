"""Vyroxis simplified Flask application factory (Firebase Auth + Firestore + upload-fitted Isolation Forest)."""

import os
from pathlib import Path
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from app.config import Config, FRONTEND_DIST_DIR

_STATIC_EXTS = {
    ".js", ".css", ".map", ".jpg", ".jpeg", ".png", ".gif", ".webp",
    ".svg", ".ico", ".woff", ".woff2", ".ttf", ".json", ".txt", ".csv",
}

_DEFAULT_CORS_ORIGINS = [
    "https://vyroxis.cloud.run",
    "https://vyroxis-61140930657.asia-southeast1.run.app",
    "https://vyroxis-a7zuewnnxa-as.a.run.app",
    "http://localhost:5000",
    "http://localhost:5173",
    "http://localhost:8080",
]


def create_app(config_override: dict | None = None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    if config_override:
        app.config.update(config_override)

    env_origins = os.environ.get("CORS_ORIGINS", "").strip()
    origins = [o.strip() for o in env_origins.split(",") if o.strip()] if env_origins else _DEFAULT_CORS_ORIGINS

    CORS(
        app,
        resources={r"/api/*": {"origins": origins}},
        allow_headers=["Content-Type", "Authorization"],
        methods=["GET", "POST", "OPTIONS"],
    )

    from app.api.auth import auth_bp
    from app.api.dashboard import dashboard_bp
    from app.api.uploads import uploads_bp
    from app.api.alerts import alerts_bp
    from app.api.history import history_bp

    for bp in (auth_bp, dashboard_bp, uploads_bp, alerts_bp, history_bp):
        app.register_blueprint(bp)

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"status": "ok", "service": "Vyroxis"}), 200

    @app.route("/api/<path:_subpath>", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
    def api_not_found(_subpath: str):
        return jsonify({"error": "API endpoint not found"}), 404

    @app.errorhandler(400)
    def bad_request(err):
        return jsonify({"error": "Bad request", "details": str(err)}), 400

    @app.errorhandler(401)
    def unauthorized(_err):
        return jsonify({"error": "Unauthorized"}), 401

    @app.errorhandler(404)
    def not_found(_err):
        return jsonify({"error": "Resource not found"}), 404

    @app.errorhandler(413)
    def payload_too_large(_err):
        return jsonify({"error": "Uploaded file exceeds the 5 MB limit."}), 413

    @app.errorhandler(500)
    def internal_error(_err):
        return jsonify({"error": "Internal server error"}), 500

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_spa(path: str):
        dist = Path(FRONTEND_DIST_DIR)
        if dist.exists():
            if path in ("", "index.html"):
                landing_file = dist / "landing.html"
                if landing_file.exists():
                    return send_from_directory(str(dist), "landing.html")
            candidate = dist / path
            if path and candidate.exists() and candidate.is_file():
                return send_from_directory(str(dist), path)
            index_file = dist / "index.html"
            if path and Path(path).suffix.lower() in _STATIC_EXTS:
                return jsonify({"error": "File not found"}), 404
            if index_file.exists():
                return send_from_directory(str(dist), "index.html")
        if path and Path(path).suffix.lower() in _STATIC_EXTS:
            return jsonify({"error": "File not found"}), 404
        return jsonify({"service": "Vyroxis API", "status": "running"}), 200

    return app
