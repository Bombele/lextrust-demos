#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
COMMIT_MSG="${2:-chore(scripts): add export_prospect_outreach_queue.sh and commit_export_prospect_outreach_queue.sh}"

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

for f in scripts/export_prospect_outreach_queue.sh scripts/commit_export_prospect_outreach_queue.sh; do
  if [ -f "$f" ]; then
    timeout 2s git add "$f"
  fi
done

if timeout 2s git diff --cached --quiet; then
  echo "INFO : aucun changement indexe a commiter."
else
  timeout 5s git commit -m "$COMMIT_MSG"
  timeout 15s git push origin main
fi

echo "OK : export_prospect_outreach_queue.sh publie sur origin/main."
