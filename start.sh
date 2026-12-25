#!/usr/bin/env bash
set -euo pipefail

# Vyroxis One-Command Local Launcher
# Usage: ./start.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ ! -d ".venv" ]; then
  echo "[1/4] Creating Python virtual environment..."
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
fi

if [ ! -f "ml/models/isolation_forest.joblib" ]; then
  echo "[2/4] Generating synthetic dataset & training Isolation Forest model..."
  .venv/bin/python ml/scripts/generate_dataset.py
  .venv/bin/python ml/scripts/train_model.py
fi

if [ ! -f "database/vyroxis.db" ]; then
  echo "[3/4] Initializing SQLite database with DEMO DATA seed..."
  .venv/bin/python database/init_db.py
fi

echo "[4/4] Building frontend bundle (if missing) and launching servers..."
if [ ! -d "frontend/node_modules" ]; then
  (cd frontend && npm install)
fi

echo ""
echo "Starting Flask API on http://localhost:5000 ..."
.venv/bin/python backend/run.py &
BACKEND_PID=$!

cleanup() {
  echo ""
  echo "Shutting down Vyroxis..."
  kill "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting React Vite Dev Server on http://localhost:5173 ..."
echo "Demo Login -> admin@vyroxis.local / Admin@12345"
echo ""
(cd frontend && npm run dev)
