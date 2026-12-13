#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

TARGET_NAME="${1:-}"
REPO_DIR="${2:-$HOME/projects/lextrust-demos}"
BRIEFS_DIR="${3:-$HOME/.cache/lextrust_prospect_briefs}"

if [ -z "$TARGET_NAME" ]; then
  echo "ECHEC : usage -> $0 \"Nom Cible\" [\"RepoDir\"] [\"BriefsDir\"]" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

SLUG="$(printf '%s' "$TARGET_NAME" | tr '[:upper:]' '[:lower:]' | tr -cs 'a-z0-9' '_' | sed -e 's/^_//' -e 's/_$//')"
if [ -z "$SLUG" ]; then
  echo "ECHEC : impossible de generer un identifiant valide pour '$TARGET_NAME'." >&2
  exit 1
fi

BRIEF_FILE="$BRIEFS_DIR/${SLUG}.txt"

if [ ! -f "$BRIEF_FILE" ] && [ -x "$REPO_DIR/scripts/generate_prospect_briefs.sh" ]; then
  timeout 2s bash "$REPO_DIR/scripts/generate_prospect_briefs.sh" "$REPO_DIR" "$BRIEFS_DIR" >/dev/null
fi

if [ ! -f "$BRIEF_FILE" ]; then
  echo "ECHEC : fiche introuvable -> $BRIEF_FILE" >&2
  exit 1
fi

timeout 2s awk 'found { print } /^Message :/ { found = 1 }' "$BRIEF_FILE"
