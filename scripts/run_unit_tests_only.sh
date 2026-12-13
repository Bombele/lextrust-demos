#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"

if [ ! -d "$REPO_DIR" ]; then
  echo "ECHEC : repertoire depot introuvable dans $REPO_DIR" >&2
  exit 1
fi

cd "$REPO_DIR"

PYTHONDONTWRITEBYTECODE=1 timeout 7s python3 -m unittest discover -s tests -v

timeout 3s find . -type d -name "__pycache__" -prune -exec rm -rf {} +
timeout 2s find . -type f \( -name "*.pyc" -o -name "*.pyo" \) -delete

echo "OK : tests unitaires isoles executes et purges (<= 12s, hors reseau)."
