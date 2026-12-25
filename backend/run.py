"""Entrypoint to launch the Vyroxis Flask API server locally or on Cloud Run."""

import os
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402

app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", os.environ.get("VYROXIS_PORT", "8080")))
    host = "0.0.0.0" if os.environ.get("K_SERVICE") else "127.0.0.1"
    debug = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
    print(f"Starting Vyroxis API on http://localhost:{port} (debug={debug})")
    app.run(host=host, port=port, debug=debug, threaded=True, use_reloader=False)
