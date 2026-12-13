#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

SITE_URL="${1:-https://lextrust.cloud}"
ASSET_PATH="${2:-/assets/app.js}"

if ! command -v curl >/dev/null 2>&1; then
  echo "ECHEC : curl introuvable dans l'environnement." >&2
  exit 1
fi

HTML_BODY="$(timeout 12s curl -fsSL --connect-timeout 5 --max-time 10 "$SITE_URL/")"
if [ -z "$HTML_BODY" ]; then
  echo "ECHEC : reponse vide sur $SITE_URL/" >&2
  exit 1
fi

JS_BODY="$(timeout 12s curl -fsSL --connect-timeout 5 --max-time 10 "${SITE_URL}${ASSET_PATH}")"
if [ -z "$JS_BODY" ]; then
  echo "ECHEC : reponse vide sur ${SITE_URL}${ASSET_PATH}" >&2
  exit 1
fi

COMBINED_PAYLOAD="${HTML_BODY}"$'\n'"${JS_BODY}"

if ! printf '%s' "$COMBINED_PAYLOAD" | grep -q "recordTrace"; then
  echo "ECHEC : marqueur 'recordTrace' absent en live sur $SITE_URL." >&2
  exit 1
fi

if ! printf '%s' "$COMBINED_PAYLOAD" | grep -q "SYNC:"; then
  echo "ECHEC : marqueur 'SYNC:' absent en live sur $SITE_URL." >&2
  exit 1
fi

echo "OK : parite live verifiee sur $SITE_URL (HTTP 200, recordTrace et SYNC: presents)."
