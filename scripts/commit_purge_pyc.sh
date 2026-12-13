#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
COMMIT_MSG="${2:-chore(scripts): purge tracked pyc artifacts and add purge_pyc.sh}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : dépôt Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

cd "$REPO_DIR"

CURRENT_BRANCH="$(timeout 10s git rev-parse --abbrev-ref HEAD)"
if [ "$CURRENT_BRANCH" != "main" ]; then
  echo "ECHEC : branche active '$CURRENT_BRANCH' différente de 'main'." >&2
  exit 1
fi

timeout 10s git add -u
if [ -f "scripts/purge_pyc.sh" ]; then
  timeout 10s git add scripts/purge_pyc.sh
fi
if [ -f "scripts/commit_purge_pyc.sh" ]; then
  timeout 10s git add scripts/commit_purge_pyc.sh
fi

if timeout 10s git diff --cached --quiet; then
  echo "INFO : aucun changement indexé à commiter."
else
  timeout 15s git commit -m "$COMMIT_MSG"
  timeout 30s git push origin main
fi

timeout 10s git status -sb
timeout 10s git log -1 --oneline
echo "OK : purge bytecode et scripts publiés sur origin/main."
