"""Vyroxis Flask Application Factory."""

from pathlib import Path
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from app.config import Config, FRONTEND_DIST_DIR
from app.db import close_db
from app.services.ml_service import get_detector
from app.services.network_monitor import demo_monitor


def create_app(config_override: dict | None = None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    if config_override:
        app.config.update(config_override)

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
    )

    # Ensure database schema exists & warm up ML detector
    db_path = Path(app.config["DATABASE_PATH"])
    if not db_path.exists():
        import sys
        db_dir = str(Path(__file__).resolve().parents[2] / "database")
        if db_dir not in sys.path:
            sys.path.insert(0, db_dir)
        from init_db import initialize_database
        initialize_database(db_path=db_path, reset=False)

    demo_monitor.configure(str(db_path))
    get_detector()

    app.teardown_appcontext(close_db)

    # Register API blueprints
    from app.api.auth import auth_bp
    from app.api.dashboard import dashboard_bp
    from app.api.events import events_bp
    from app.api.threats import threats_bp
    from app.api.alerts import alerts_bp
    from app.api.incidents import incidents_bp
    from app.api.monitor import monitor_bp
    from app.api.reports import reports_bp
    from app.api.settings import settings_bp

    for bp in (auth_bp, dashboard_bp, events_bp, threats_bp, alerts_bp, incidents_bp, monitor_bp, reports_bp, settings_bp):
        app.register_blueprint(bp)

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({
            "status": "ok",
            "service": "Vyroxis Autonomous Cyber Threat Detection & Response API",
            "demo_mode": True,
        }), 200

    # Global JSON error handlers
    @app.errorhandler(400)
    def bad_request(err):
        return jsonify({"error": "Bad request", "details": str(err)}), 400

    @app.errorhandler(401)
    def unauthorized(err):
        return jsonify({"error": "Unauthorized"}), 401

    @app.errorhandler(403)
    def forbidden(err):
        return jsonify({"error": "Forbidden"}), 403

    @app.errorhandler(404)
    def not_found(err):
        return jsonify({"error": "Resource not found"}), 404

    @app.errorhandler(413)
    def payload_too_large(err):
        return jsonify({"error": "Request body too large"}), 413

    @app.errorhandler(500)
    def internal_error(err):
        return jsonify({"error": "Internal server error"}), 500

    # Serve built React SPA when present (convenient single-server production launch)
    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_spa(path: str):
        if path.startswith("api/"):
            return jsonify({"error": "API endpoint not found"}), 404
        dist = Path(FRONTEND_DIST_DIR)
        if dist.exists():
            candidate = dist / path
            if path and candidate.exists() and candidate.is_file():
                return send_from_directory(str(dist), path)
            index_file = dist / "index.html"
            if index_file.exists():
                return send_from_directory(str(dist), "index.html")
        return jsonify({
            "service": "Vyroxis Backend API",
            "status": "running",
            "hint": "Start the React frontend with `cd frontend && npm run dev` or build it with `npm run build`.",
        }), 200

    return app
