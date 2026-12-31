#!/usr/bin/env bash
# Lance Elen Sheets en local : backend API + frontend sur http://localhost:8787
set -euo pipefail
cd "$(dirname "$0")/.."
export PORT="${PORT:-8787}"
export HOST="${HOST:-127.0.0.1}"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 ou plus est requis (https://nodejs.org)." >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node.js 20 ou plus est requis (version détectée : $(node -v))." >&2
  exit 1
fi
echo "Elen Sheets démarre sur http://${HOST}:${PORT}"
exec node backend/server.js
