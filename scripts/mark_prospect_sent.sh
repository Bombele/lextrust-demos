#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

TARGET_NAME="${1:-}"
CHANNEL="${2:-direct}"
STATUS="${3:-SENT}"
REPO_DIR="${4:-$HOME/projects/lextrust-demos}"

if [ -z "$TARGET_NAME" ]; then
  echo "ECHEC : usage -> $0 \"Nom Cible\" [\"Canal\"] [\"Statut\"] [\"RepoDir\"]" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

CACHE_DIR="$HOME/.cache"
LOG_FILE="$CACHE_DIR/lextrust_outreach_log.tsv"

mkdir -p "$CACHE_DIR"
if [ ! -f "$LOG_FILE" ]; then
  printf 'timestamp_utc\ttarget\tchannel\tstatus\n' > "$LOG_FILE"
fi

TS_UTC="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
CLEAN_TARGET="$(printf '%s' "$TARGET_NAME" | tr '\t\r\n' '   ')"
CLEAN_CHANNEL="$(printf '%s' "$CHANNEL" | tr '\t\r\n' '   ')"
CLEAN_STATUS="$(printf '%s' "$STATUS" | tr '\t\r\n' '   ')"

printf '%s\t%s\t%s\t%s\n' "$TS_UTC" "$CLEAN_TARGET" "$CLEAN_CHANNEL" "$CLEAN_STATUS" >> "$LOG_FILE"

timeout 2s tail -n 10 "$LOG_FILE"
echo "OK : envoi journalise pour '$CLEAN_TARGET' ($CLEAN_CHANNEL / $CLEAN_STATUS) dans $LOG_FILE."
