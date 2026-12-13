#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : depot Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif ($REPO_DIR/.git/index.lock)." >&2
  exit 1
fi

cd "$REPO_DIR"

timeout 3s find . -type d -name "__pycache__" -prune -exec rm -rf {} +
timeout 2s find . -type f \( -name "*.pyc" -o -name "*.pyo" \) -delete
timeout 2s git status -sb

echo "OK : bytecode Python purge (__pycache__, *.pyc, *.pyo) dans $REPO_DIR."
