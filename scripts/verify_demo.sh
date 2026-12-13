#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
INDEX_FILE="$REPO_DIR/public/index.html"
APP_JS_FILE="$REPO_DIR/public/assets/app.js"
SITE_URL="${LEXTRUST_DEMO_URL:-https://lextrust.cloud}"
MAX_BODY_BYTES=200000

if [ ! -f "$INDEX_FILE" ]; then
  echo "ECHEC : fichier manquant $INDEX_FILE" >&2
  exit 1
fi

if [ ! -f "$APP_JS_FILE" ]; then
  echo "ECHEC : fichier manquant $APP_JS_FILE" >&2
  exit 1
fi

if command -v node >/dev/null 2>&1; then
  timeout 15s node --check "$APP_JS_FILE"
  echo "OK : syntaxe JavaScript vérifiée via node --check"
else
  echo "AVERTISSEMENT : node absent, contrôle structurel de base effectué"
fi

timeout 15s python3 - "$INDEX_FILE" "$APP_JS_FILE" <<'PY'
import sys
from pathlib import Path

index_path = Path(sys.argv[1])
app_js_path = Path(sys.argv[2])

html = index_path.read_text(encoding="utf-8")
js = app_js_path.read_text(encoding="utf-8")

required_html_tokens = [
    'id="engine-card-sku"',
    'id="engine-card-sla"',
    'id="engine-card-webhook"',
    'id="demo-mode"',
    'id="demo-run-meta"',
    'id="demo-verdict"',
    'id="sim-volume-range"',
    "./assets/app.js",
]
for token in required_html_tokens:
    if token not in html:
        raise SystemExit(f"ECHEC HTML : token manquant {token}")

required_js_tokens = [
    "engine-card-sku",
    "engine-card-sla",
    "engine-card-webhook",
    "syncEngineCards",
    "selectEngine",
    "CLICK:sla",
    "SYNC:",
]
for token in required_js_tokens:
    if token not in js:
        raise SystemExit(f"ECHEC JS : token manquant {token}")

print(f"OK : intégrité locale validée (HTML={len(html)}o, JS={len(js)}o)")
PY

if command -v curl >/dev/null 2>&1; then
  BODY_FILE="$(mktemp)"
  trap 'rm -f "$BODY_FILE"' EXIT

  HTTP_CODE="$(timeout 15s curl -sS -L --max-time 12 -o "$BODY_FILE" -w "%{http_code}" "$SITE_URL" || true)"
  if [ "$HTTP_CODE" != "200" ]; then
    echo "AVERTISSEMENT : HTTP $HTTP_CODE sur $SITE_URL" >&2
    exit 2
  fi

  head -c "$MAX_BODY_BYTES" "$BODY_FILE" | timeout 10s python3 -c '
import sys
data = sys.stdin.read()
if "engine-card-sla" not in data:
    raise SystemExit("ECHEC LIGNE : engine-card-sla absent sur la réponse live")
print("OK : réponse live 200 validée sur", sys.argv[1] if len(sys.argv) > 1 else "lextrust.cloud")
' "$SITE_URL"
else
  echo "AVERTISSEMENT : curl non installé, vérification réseau ignorée"
fi
