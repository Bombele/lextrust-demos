#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
LOG_FILE="${2:-$HOME/.cache/lextrust_outreach_log.tsv}"

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

mkdir -p "$(dirname "$LOG_FILE")"
TMP_LOG="${LOG_FILE}.tmp.$$"
TS_UTC="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

{
  printf 'timestamp_utc\ttarget\tchannel\tstatus\n'
  printf '%s\tVenot Solutions\tnone\tPENDING\n' "$TS_UTC"
  printf '%s\tCaracas Development\tnone\tPENDING\n' "$TS_UTC"
  printf '%s\tAlmaSell\tnone\tPENDING\n' "$TS_UTC"
  printf '%s\tTransriver\tnone\tPENDING\n' "$TS_UTC"
} > "$TMP_LOG"

mv "$TMP_LOG" "$LOG_FILE"
timeout 2s cat "$LOG_FILE"
echo "OK : journal reinitialise en PENDING (aucun message envoye) dans $LOG_FILE."
