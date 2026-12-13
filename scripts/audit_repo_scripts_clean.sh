#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : depot Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

if [ ! -d "$REPO_DIR/scripts" ]; then
  echo "ECHEC : dossier scripts/ introuvable dans $REPO_DIR" >&2
  exit 1
fi

shopt -s nullglob
SCRIPT_FILES=("$REPO_DIR/scripts"/*.sh)
shopt -u nullglob

if [ "${#SCRIPT_FILES[@]}" -eq 0 ]; then
  echo "ECHEC : aucun script .sh trouve dans $REPO_DIR/scripts" >&2
  exit 1
fi

MISSING_EXEC=0
for s in "${SCRIPT_FILES[@]}"; do
  if [ ! -x "$s" ]; then
    echo "ALERTE : script non executable -> $s" >&2
    MISSING_EXEC=$((MISSING_EXEC + 1))
  fi
done

if [ "$MISSING_EXEC" -gt 0 ]; then
  echo "ECHEC : $MISSING_EXEC script(s) sans droit d'execution." >&2
  exit 1
fi

echo "=== ETAT GIT COURT ==="
timeout 2s git -C "$REPO_DIR" status --short

echo "OK : ${#SCRIPT_FILES[@]} scripts executables verifies et depot audite."
