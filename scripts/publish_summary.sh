#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
COMMIT_MSG="${2:-chore(scripts): publish audit_final_repo.sh and status_summary.sh}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : depot Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

cd "$REPO_DIR"

CURRENT_BRANCH="$(timeout 10s git rev-parse --abbrev-ref HEAD)"
if [ "$CURRENT_BRANCH" != "main" ]; then
  echo "ECHEC : branche active '$CURRENT_BRANCH' differente de 'main'." >&2
  exit 1
fi

for f in scripts/audit_final_repo.sh scripts/status_summary.sh scripts/publish_summary.sh; do
  if [ -f "$f" ]; then
    timeout 10s git add "$f"
  fi
done

if timeout 10s git diff --cached --quiet; then
  echo "INFO : aucun changement indexe a commiter."
else
  timeout 15s git commit -m "$COMMIT_MSG"
  timeout 20s git push origin main
fi

timeout 10s git status -sb
timeout 10s git log -1 --oneline
echo "OK : scripts d'audit publies et alignes sur origin/main."
