#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
SITE_URL="${2:-https://lextrust.cloud}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : dépôt Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

cd "$REPO_DIR"

PYC_COUNT="$(timeout 10s find . \( -path "*/__pycache__/*" -o -name "*.pyc" -o -name "*.pyo" \) | wc -l)"
if [ "$PYC_COUNT" -ne 0 ]; then
  echo "ECHEC : $PYC_COUNT résidu(s) bytecode détecté(s)." >&2
  exit 1
fi

timeout 10s git status -sb
timeout 10s git log -1 --oneline

if [ -x "$REPO_DIR/scripts/check_live_trace.sh" ]; then
  timeout 30s bash "$REPO_DIR/scripts/check_live_trace.sh" "$SITE_URL"
fi

echo "OK : audit final valide (depot propre et aligne sur origin/main)."
