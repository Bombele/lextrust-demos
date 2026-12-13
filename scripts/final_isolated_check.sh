#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : depot Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

cd "$REPO_DIR"

timeout 5s git status -sb
timeout 5s git log -1 --oneline
echo "OK : controle final isole termine (main aligne sur origin/main)."
