"""Entrypoint to launch the Vyroxis Flask REST API server."""

import os
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402

app = create_app()

if __name__ == "__main__":
    host = os.environ.get("VYROXIS_HOST", "0.0.0.0")
    port = int(os.environ.get("VYROXIS_PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
    print(f"Starting Vyroxis API on http://{host}:{port} (debug={debug})")
    app.run(host=host, port=port, debug=debug, threaded=True, use_reloader=False)
