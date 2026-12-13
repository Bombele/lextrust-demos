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

CURRENT_BRANCH="$(timeout 2s git rev-parse --abbrev-ref HEAD)"
if [ "$CURRENT_BRANCH" != "main" ]; then
  echo "ECHEC : branche active '$CURRENT_BRANCH' differente de 'main'." >&2
  exit 1
fi

timeout 20s git push origin main
timeout 2s git status -sb
timeout 1s git log -1 --oneline
echo "OK : push main termine et etat local verifie (<= 25s)."
