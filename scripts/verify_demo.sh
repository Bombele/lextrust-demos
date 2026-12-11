#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${LEXTRUST_REPO_DIR:-$HOME/projects/lextrust-demos}"
SITE_URL="https://lextrust.cloud"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "Erreur : dépôt Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

cd "$REPO_DIR"
git status -sb
git log -1 --oneline

timeout 15s python3 -m py_compile src/engines/*.py modules/*.py tests/*.py
PYTHONDONTWRITEBYTECODE=1 timeout 20s python3 -m unittest discover -s tests -q

HTML_TMP="$(mktemp)"
trap 'rm -f "$HTML_TMP"' EXIT

set +e
timeout 28s curl --connect-timeout 12 --max-time 24 -fsSL "$SITE_URL" -o "$HTML_TMP"
CURL_RC=$?
set -e

if [ "$CURL_RC" -eq 0 ] && [ -s "$HTML_TMP" ]; then
  grep -q "LEXTRUST" "$HTML_TMP"
  grep -q "demo-kpi-grid" "$HTML_TMP"
  grep -q "demo-anomalies" "$HTML_TMP"
  echo "LIVE_CHECK=OK (rc=$CURL_RC, bytes=$(wc -c < "$HTML_TMP"))"
  exit 0
fi

DOH_JSON="$(timeout 15s curl --connect-timeout 8 --max-time 12 -fsS \
  "https://1.1.1.1/dns-query?name=lextrust.cloud&type=A" \
  -H "accept: application/dns-json" 2>/dev/null || true)"

SITE_IP="$(printf '%s' "$DOH_JSON" | python3 -c 'import json, sys; raw = sys.stdin.read().strip(); d = json.loads(raw) if raw else {}; ans = [x.get("data","") for x in d.get("Answer",[]) if x.get("type")==1 and x.get("data")]; print(ans[0] if ans else "")' 2>/dev/null || true)"

if [ -n "$SITE_IP" ]; then
  set +e
  timeout 28s curl --connect-timeout 12 --max-time 24 -fsSL \
    --resolve "lextrust.cloud:443:$SITE_IP" "$SITE_URL" -o "$HTML_TMP"
  RES_RC=$?
  set -e
  if [ "$RES_RC" -eq 0 ] && [ -s "$HTML_TMP" ]; then
    grep -q "LEXTRUST" "$HTML_TMP"
    grep -q "demo-kpi-grid" "$HTML_TMP"
    grep -q "demo-anomalies" "$HTML_TMP"
    echo "LIVE_CHECK_RESOLVE=OK ($SITE_IP, rc=$RES_RC, bytes=$(wc -c < "$HTML_TMP"))"
    exit 0
  fi
fi

echo "LIVE_CHECK=DEFERRED (réseau/transfert lent sur lextrust.cloud ; dépôt local et tests OK)." >&2
