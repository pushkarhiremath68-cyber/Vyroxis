#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ ! -f "firebase-applet-config.json" ] || [ ! -f "frontend/src/firebase-applet-config.json" ]; then
  echo "Missing firebase-applet-config.json. Copy firebase-applet-config.example.json and fill in your Firebase project values."
  exit 1
fi

if [ ! -d ".venv" ]; then
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
fi

if [ ! -d "frontend/node_modules" ]; then
  (cd frontend && npm install)
fi

if [ ! -d "frontend/dist" ]; then
  (cd frontend && npm run build)
fi

echo "Starting Vyroxis on http://localhost:${PORT:-8080} ..."
exec .venv/bin/python backend/run.py
