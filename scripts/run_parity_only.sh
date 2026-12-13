#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

SITE_URL="${1:-https://lextrust.cloud}"
ASSET_PATH="${2:-/assets/app.js}"

if ! command -v curl >/dev/null 2>&1; then
  echo "ECHEC : curl introuvable." >&2
  exit 1
fi

HTML_BODY="$(curl -fsSL --connect-timeout 4 --max-time 5 "$SITE_URL/")"
JS_BODY="$(curl -fsSL --connect-timeout 4 --max-time 5 "${SITE_URL}${ASSET_PATH}")"

if [ -z "$HTML_BODY" ] || [ -z "$JS_BODY" ]; then
  echo "ECHEC : payload vide recu depuis $SITE_URL." >&2
  exit 1
fi

COMBINED_PAYLOAD="${HTML_BODY}"$'\n'"${JS_BODY}"

if ! printf '%s' "$COMBINED_PAYLOAD" | grep -q "recordTrace"; then
  echo "ECHEC : marqueur 'recordTrace' absent sur $SITE_URL." >&2
  exit 1
fi

if ! printf '%s' "$COMBINED_PAYLOAD" | grep -q "SYNC:"; then
  echo "ECHEC : marqueur 'SYNC:' absent sur $SITE_URL." >&2
  exit 1
fi

echo "OK : parite live isolée validee sur $SITE_URL (recordTrace et SYNC: presents)."
