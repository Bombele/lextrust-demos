#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
CACHE_DIR="${2:-$HOME/.cache}"

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

TARGETS_FILE="$CACHE_DIR/lextrust_protection_targets.list"
BRIEFS_DIR="$CACHE_DIR/lextrust_prospect_briefs"
LOG_FILE="$CACHE_DIR/lextrust_outreach_log.tsv"

echo "=== CIBLES ENREGISTREES ==="
if [ -f "$TARGETS_FILE" ]; then
  timeout 1s cat "$TARGETS_FILE"
else
  echo "INFO : aucun fichier $TARGETS_FILE (cibles de base : Venot Solutions, Caracas Development, AlmaSell, Transriver)."
fi

echo "=== FICHES PRETES ==="
if [ -d "$BRIEFS_DIR" ]; then
  timeout 1s ls -1 "$BRIEFS_DIR" 2>/dev/null || echo "INFO : dossier vide."
else
  echo "INFO : dossier $BRIEFS_DIR absent."
fi

echo "=== DERNIERS ENVOIS (LOG) ==="
if [ -f "$LOG_FILE" ]; then
  timeout 1s tail -n 15 "$LOG_FILE"
else
  echo "INFO : aucun journal $LOG_FILE."
fi

echo "OK : synthese de prospection affichee."
