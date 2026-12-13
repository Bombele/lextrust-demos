#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
BRIEFS_DIR="${2:-$HOME/.cache/lextrust_prospect_briefs}"
QUEUE_FILE="${3:-$HOME/.cache/lextrust_outreach_queue.txt}"

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

mkdir -p "$BRIEFS_DIR" "$(dirname "$QUEUE_FILE")"

if [ ! -f "$BRIEFS_DIR/venot_solutions.txt" ] && [ -x "$REPO_DIR/scripts/generate_prospect_briefs.sh" ]; then
  timeout 2s bash "$REPO_DIR/scripts/generate_prospect_briefs.sh" "$REPO_DIR" "$BRIEFS_DIR" >/dev/null
fi

TMP_QUEUE="${QUEUE_FILE}.tmp.$$"
: > "$TMP_QUEUE"

shopt -s nullglob
FILES=("$BRIEFS_DIR"/*.txt)
shopt -u nullglob

if [ "${#FILES[@]}" -eq 0 ]; then
  echo "ECHEC : aucune fiche de prospection trouvee dans $BRIEFS_DIR." >&2
  rm -f "$TMP_QUEUE"
  exit 1
fi

for f in "${FILES[@]}"; do
  printf '========================================\n' >> "$TMP_QUEUE"
  timeout 1s cat "$f" >> "$TMP_QUEUE"
  printf '\n' >> "$TMP_QUEUE"
done

mv "$TMP_QUEUE" "$QUEUE_FILE"
timeout 1s ls -lh "$QUEUE_FILE"
echo "OK : file d'envoi consolidee dans $QUEUE_FILE (${#FILES[@]} cibles)."
