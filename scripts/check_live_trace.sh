#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

SITE_URL="${1:-https://lextrust.cloud}"
BASE_URL="${SITE_URL%/}"
TS_BUST="$(timeout 10s date +%s)"
HTML_URL="${BASE_URL}/?cb=${TS_BUST}"
JS_URL="${BASE_URL}/assets/app.js?v=20261213-1&cb=${TS_BUST}"
MAX_BYTES=300000

TMP_HTML="$(mktemp)"
TMP_JS="$(mktemp)"
trap 'rm -f "$TMP_HTML" "$TMP_JS"' EXIT

HTML_CODE="$(timeout 15s curl -sS -L --max-time 12 \
  -H "Cache-Control: no-cache, no-store" \
  -H "Pragma: no-cache" \
  -o "$TMP_HTML" -w "%{http_code}" "$HTML_URL" || true)"

JS_CODE="$(timeout 15s curl -sS -L --max-time 12 \
  -H "Cache-Control: no-cache, no-store" \
  -H "Pragma: no-cache" \
  -o "$TMP_JS" -w "%{http_code}" "$JS_URL" || true)"

echo "HTTP_STATUS : html=${HTML_CODE} js=${JS_CODE}"

if [ "$HTML_CODE" != "200" ] || [ "$JS_CODE" != "200" ]; then
  echo "ECHEC : statut HTTP inattendu sur ${BASE_URL}" >&2
  exit 2
fi

head -c "$MAX_BYTES" "$TMP_HTML" > "${TMP_HTML}.cut"
head -c "$MAX_BYTES" "$TMP_JS" > "${TMP_JS}.cut"

timeout 15s python3 - "${TMP_HTML}.cut" "${TMP_JS}.cut" <<'PY'
import sys
from pathlib import Path

html_txt = Path(sys.argv[1]).read_text(encoding="utf-8", errors="replace")
js_txt = Path(sys.argv[2]).read_text(encoding="utf-8", errors="replace")

html_checks = [
    'id="engine-card-sku"',
    'id="engine-card-sla"',
    'id="engine-card-webhook"',
    'id="demo-run-meta"',
    'app.js?v=20261213-1',
]
for item in html_checks:
    if item not in html_txt:
        raise SystemExit(f"ECHEC HTML LIVE : absent -> {item}")

js_checks = [
    "recordTrace",
    "CLICK:sla",
    "CLICK:webhook",
    "SYNC:",
]
for item in js_checks:
    if item not in js_txt:
        raise SystemExit(f"ECHEC JS LIVE : absent -> {item}")

print(f"OK LIVE : HTML ({len(html_txt)}o) et JS ({len(js_txt)}o) synchronisés")
PY
