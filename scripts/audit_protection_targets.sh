#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"

if [ ! -d "$REPO_DIR" ]; then
  echo "ECHEC : repertoire cible introuvable -> $REPO_DIR" >&2
  exit 1
fi

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

# Cible 1 : Depot Git & scripts de controle
if [ ! -d "$REPO_DIR/.git" ] || [ ! -d "$REPO_DIR/scripts" ]; then
  echo "ECHEC [Cible 1 - Depot/Scripts] : structure .git ou scripts manquante." >&2
  exit 1
fi
timeout 2s git -C "$REPO_DIR" rev-parse --is-inside-work-tree >/dev/null
echo "OK [Cible 1 - Depot/Scripts] : depot Git valide et scripts presents."

# Cible 2 : Surface publique / artefacts front
if [ ! -f "$REPO_DIR/public/index.html" ] || [ ! -f "$REPO_DIR/public/assets/app.js" ]; then
  echo "ECHEC [Cible 2 - Public/Front] : index.html ou assets/app.js manquant." >&2
  exit 1
fi
echo "OK [Cible 2 - Public/Front] : artefacts publics presents."

# Cible 3 : Moteurs, modules & tests
if [ ! -d "$REPO_DIR/src" ] || [ ! -d "$REPO_DIR/modules" ] || [ ! -f "$REPO_DIR/tests/test_engines.py" ]; then
  echo "ECHEC [Cible 3 - Moteurs/Tests] : src, modules ou tests/test_engines.py manquant." >&2
  exit 1
fi
echo "OK [Cible 3 - Moteurs/Tests] : architecture moteurs/modules/tests presente."

# Cible 4 : Environnement & permissions locales (sans exposer de secrets)
for bin_name in git curl python3; do
  if ! command -v "$bin_name" >/dev/null 2>&1; then
    echo "ECHEC [Cible 4 - Environnement] : binaire requis absent -> $bin_name" >&2
    exit 1
  fi
done

ENV_FILE="$REPO_DIR/.env"
if [ -f "$ENV_FILE" ]; then
  chmod 600 "$ENV_FILE"
  echo "OK [Cible 4 - Environnement] : binaires OK et .env verrouille en mode 600."
else
  echo "OK [Cible 4 - Environnement] : binaires OK (aucun .env local present)."
fi

timeout 2s git -C "$REPO_DIR" status -sb
echo "OK : audit des 4 cibles de protection termine."
