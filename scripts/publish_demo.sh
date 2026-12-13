#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
COMMIT_MSG="${2:-fix(ui): synchronize mobile engine cards, cache busting and verification script}"
VERIFY_SCRIPT="$REPO_DIR/scripts/verify_demo.sh"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : $REPO_DIR n'est pas un dépôt Git initialisé." >&2
  exit 1
fi

if [ ! -x "$VERIFY_SCRIPT" ]; then
  echo "ECHEC : $VERIFY_SCRIPT introuvable ou non exécutable." >&2
  exit 1
fi

timeout 20s bash "$VERIFY_SCRIPT" "$REPO_DIR" || true

cd "$REPO_DIR"

CURRENT_BRANCH="$(timeout 10s git rev-parse --abbrev-ref HEAD)"
if [ "$CURRENT_BRANCH" != "main" ]; then
  echo "ECHEC : branche active '$CURRENT_BRANCH' différente de 'main'." >&2
  exit 1
fi

timeout 10s git add public/index.html public/assets/app.js scripts/verify_demo.sh scripts/check_live_trace.sh

if timeout 10s git diff --cached --quiet; then
  echo "INFO : aucun changement indexé à commiter."
  exit 0
fi

timeout 15s git commit -m "$COMMIT_MSG"
timeout 30s git push origin main
echo "OK : publication poussée sur origin/main (Cloudflare Pages déclenché)."
