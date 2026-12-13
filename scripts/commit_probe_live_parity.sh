#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
COMMIT_MSG="${2:-chore(scripts): add probe_live_parity.sh for bounded live parity check}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : depot Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif ($REPO_DIR/.git/index.lock)." >&2
  exit 1
fi

cd "$REPO_DIR"

CURRENT_BRANCH="$(timeout 5s git rev-parse --abbrev-ref HEAD)"
if [ "$CURRENT_BRANCH" != "main" ]; then
  echo "ECHEC : branche active '$CURRENT_BRANCH' differente de 'main'." >&2
  exit 1
fi

if [ ! -f "scripts/probe_live_parity.sh" ]; then
  echo "ECHEC : fichier manquant scripts/probe_live_parity.sh" >&2
  exit 1
fi

timeout 5s git add scripts/probe_live_parity.sh scripts/commit_probe_live_parity.sh

if timeout 5s git diff --cached --quiet; then
  echo "INFO : aucun changement indexe a commiter."
else
  timeout 10s git commit -m "$COMMIT_MSG"
  timeout 20s git push origin main
fi

timeout 5s git status -sb
timeout 5s git log -1 --oneline
echo "OK : probe_live_parity.sh publie et aligne sur origin/main."
