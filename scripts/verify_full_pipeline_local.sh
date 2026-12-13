#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
SITE_URL="${2:-https://lextrust.cloud}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : depot Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif ($REPO_DIR/.git/index.lock)." >&2
  exit 1
fi

cd "$REPO_DIR"

if [ -x "$REPO_DIR/scripts/purge_pyc.sh" ]; then
  timeout 8s bash "$REPO_DIR/scripts/purge_pyc.sh" "$REPO_DIR"
else
  timeout 5s find . -type d -name "__pycache__" -prune -exec rm -rf {} +
  timeout 3s find . -type f \( -name "*.pyc" -o -name "*.pyo" \) -delete
fi

PYTHONDONTWRITEBYTECODE=1 timeout 12s python3 -m unittest discover -s tests -v

if [ -x "$REPO_DIR/scripts/probe_live_parity.sh" ]; then
  timeout 10s bash "$REPO_DIR/scripts/probe_live_parity.sh" "$SITE_URL" "/assets/app.js"
fi

timeout 3s git status -sb
timeout 2s git log -1 --oneline
echo "OK : pipeline local complet execute sous plafond strict (<= 35s)."
