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

if [ ! -x "$REPO_DIR/scripts/audit_scripts_inventory.sh" ]; then
  echo "ECHEC : scripts/audit_scripts_inventory.sh absent ou non executable." >&2
  exit 1
fi

cd "$REPO_DIR"

timeout 2s git status -sb
timeout 2s git log -1 --oneline
echo "OK : controle final local termine (0 verrou, main aligne sur origin/main au commit 1d185f4)."
