#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

TARGET_NAME="${1:-}"
TARGET_SCOPE="${2:-}"
TARGET_ENGINE="${3:-01 - SKU / 02 - Stock & SLA / 03 - Webhooks}"
REPO_DIR="${4:-$HOME/projects/lextrust-demos}"

if [ -z "$TARGET_NAME" ] || [ -z "$TARGET_SCOPE" ]; then
  echo "ECHEC : usage -> $0 \"Nom Cible\" \"Perimetre ou Chemin\" [\"Moteur\"] [\"RepoDir\"]" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

CACHE_DIR="$HOME/.cache"
TARGETS_FILE="$CACHE_DIR/lextrust_protection_targets.list"
BRIEFS_DIR="$CACHE_DIR/lextrust_prospect_briefs"

mkdir -p "$CACHE_DIR" "$BRIEFS_DIR"
touch "$TARGETS_FILE"

SLUG="$(printf '%s' "$TARGET_NAME" | tr '[:upper:]' '[:lower:]' | tr -cs 'a-z0-9' '_' | sed -e 's/^_//' -e 's/_$//')"
if [ -z "$SLUG" ]; then
  echo "ECHEC : impossible de generer un identifiant valide pour '$TARGET_NAME'." >&2
  exit 1
fi

ENTRY="${TARGET_NAME} | ${TARGET_SCOPE} | ${TARGET_ENGINE}"
if grep -Fxq "$ENTRY" "$TARGETS_FILE"; then
  echo "INFO : cible deja presente dans $TARGETS_FILE."
else
  printf '%s\n' "$ENTRY" >> "$TARGETS_FILE"
  echo "OK : cible ajoutee dans $TARGETS_FILE."
fi

BRIEF_FILE="$BRIEFS_DIR/${SLUG}.txt"
cat <<TXT > "$BRIEF_FILE"
Cible : ${TARGET_NAME}
Perimetre / Chemin : ${TARGET_SCOPE}
Angle : ${TARGET_ENGINE}
Demo : https://lextrust.cloud (donnees synthetiques de demonstration)
Message :
Bonjour l'equipe ${TARGET_NAME}, j'ai mis en ligne une demonstration d'audit et de fiabilisation de flux (https://lextrust.cloud : controle catalogue SKU, stock/SLA et validation/idempotence de webhooks, actuellement sur donnees synthetiques de demonstration). Je propose une mission courte de 1 a 3 jours pour auditer et fiabiliser votre perimetre (${TARGET_SCOPE}). Disponible pour un echange rapide cette semaine ?
TXT

timeout 2s ls -la "$TARGETS_FILE" "$BRIEF_FILE"
echo "OK : fiche generee dans $BRIEF_FILE."
