#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
SITE_URL="${2:-https://lextrust.cloud}"
CHECK_SCRIPT="$REPO_DIR/scripts/check_live_trace.sh"
MAX_LIVE_ATTEMPTS=5
SLEEP_SEC=6

if [ ! -d "$REPO_DIR" ]; then
  echo "ECHEC : répertoire $REPO_DIR introuvable" >&2
  exit 1
fi

if [ ! -f "$CHECK_SCRIPT" ]; then
  echo "ECHEC : script introuvable -> $CHECK_SCRIPT" >&2
  exit 1
fi

chmod +x "$CHECK_SCRIPT"
cd "$REPO_DIR"

timeout 15s python3 -m py_compile src/engines/*.py modules/*.py tests/*.py
PYTHONDONTWRITEBYTECODE=1 timeout 20s python3 -m unittest discover -s tests -v

attempt=1
live_ok=0
while [ "$attempt" -le "$MAX_LIVE_ATTEMPTS" ]; do
  echo "=== SANTE LIVE : tentative $attempt / $MAX_LIVE_ATTEMPTS sur $SITE_URL ==="
  if timeout 30s bash "$CHECK_SCRIPT" "$SITE_URL"; then
    live_ok=1
    break
  fi
  if [ "$attempt" -lt "$MAX_LIVE_ATTEMPTS" ]; then
    sleep "$SLEEP_SEC"
  fi
  attempt=$((attempt + 1))
done

if [ "$live_ok" -ne 1 ]; then
  echo "ECHEC : controle live non confirme sur $SITE_URL" >&2
  exit 1
fi

timeout 10s git status -sb
echo "OK : sante globale validee (moteurs + live)."
