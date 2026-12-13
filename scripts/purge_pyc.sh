#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"

if [ ! -d "$REPO_DIR" ]; then
  echo "ECHEC : répertoire $REPO_DIR introuvable." >&2
  exit 1
fi

cd "$REPO_DIR"

timeout 15s find . -type d -name "__pycache__" -prune -exec rm -rf {} +
timeout 15s find . -type f \( -name "*.pyc" -o -name "*.pyo" \) -delete

REMAINING="$(timeout 10s find . \( -path "*/__pycache__/*" -o -name "*.pyc" -o -name "*.pyo" \) | wc -l)"
if [ "$REMAINING" -ne 0 ]; then
  echo "ECHEC : $REMAINING fichier(s) ou entrée(s) bytecode restant(s)." >&2
  exit 1
fi

timeout 10s git status -sb
echo "OK : purge __pycache__ et *.pyc terminée (0 résidu)."
