#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "ECHEC : depot Git introuvable dans $REPO_DIR" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif ($REPO_DIR/.git/index.lock)." >&2
  exit 1
fi

cd "$REPO_DIR"

SCRIPT_LIST="$(timeout 2s find scripts -maxdepth 1 -type f -name "*.sh" | sort)"
if [ -z "$SCRIPT_LIST" ]; then
  echo "ECHEC : aucun fichier scripts/*.sh trouve." >&2
  exit 1
fi

TRACKED_SCRIPTS="$(timeout 3s git ls-files "scripts/*.sh")"
COUNT=0

while IFS= read -r s; do
  [ -z "$s" ] && continue
  if [ ! -x "$s" ]; then
    echo "ECHEC : script non executable -> $s" >&2
    exit 1
  fi
  if ! printf '%s\n' "$TRACKED_SCRIPTS" | grep -Fxq "$s"; then
    echo "ECHEC : script non suivi dans Git -> $s" >&2
    exit 1
  fi
  COUNT=$((COUNT + 1))
done <<EOF_LIST
$SCRIPT_LIST
EOF_LIST

timeout 2s git status -sb
timeout 2s git log -1 --oneline
echo "OK : inventaire valide ($COUNT scripts *.sh executables et suivis dans Git)."
