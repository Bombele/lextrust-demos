#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_DIR="${1:-$HOME/projects/lextrust-demos}"
OUT_DIR="${2:-$HOME/.cache/lextrust_prospect_briefs}"

if [ -f "$REPO_DIR/.git/index.lock" ]; then
  echo "ECHEC : verrou Git actif -> $REPO_DIR/.git/index.lock" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"

cat <<'TXT' > "$OUT_DIR/venot_solutions.txt"
Cible : Venot Solutions
Angle : 03 - Webhooks (payload_gatekeeper.py) & 01 - SKU (sku_normalizer.py)
Demo : https://lextrust.cloud (donnees synthetiques de demonstration)
Message :
Bonjour l'equipe Venot Solutions, j'ai mis en ligne une demonstration d'audit et de fiabilisation de flux (https://lextrust.cloud : controle catalogue SKU, stock/SLA et idempotence/validation de webhooks, actuellement sur jeu de donnees synthetiques). Je propose une mission courte de 1 a 3 jours pour auditer et normaliser un flux critique sur vos donnees. Disponible pour un echange de 15 minutes cette semaine ?
TXT

cat <<'TXT' > "$OUT_DIR/caracas_development.txt"
Cible : Caracas Development
Angle : 03 - Webhooks (payload_gatekeeper.py) & 02 - Stock & SLA (stock_sla_reconciler.py)
Demo : https://lextrust.cloud (donnees synthetiques de demonstration)
Message :
Bonjour l'equipe Caracas Development, j'ai publie une suite de verification de flux API/webhooks et de coherence SLA/donnees (https://lextrust.cloud, basee sur des donnees synthetiques de demonstration). Je peux intervenir sur une mission de 1 a 3 jours pour fiabiliser vos integrations, webhooks et reconciliations. Souhaitez-vous tester un cas reel sur une mission courte ?
TXT

cat <<'TXT' > "$OUT_DIR/almasell.txt"
Cible : AlmaSell
Angle : 01 - SKU (sku_normalizer.py) & 02 - Stock & SLA (stock_sla_reconciler.py)
Demo : https://lextrust.cloud (donnees synthetiques de demonstration)
Message :
Bonjour l'equipe AlmaSell, j'ai deploye un banc de demonstration pour la normalisation SKU, la reconciliation stock/SLA et le filtrage de webhooks (https://lextrust.cloud, donnees synthetiques de demonstration). Je propose un diagnostic express de 1 a 3 jours sur vos ecarts catalogue, stocks et evenements commandes. Puis-je vous partager un exemple applique a votre flux ?
TXT

cat <<'TXT' > "$OUT_DIR/transriver.txt"
Cible : Transriver
Angle : 02 - Stock & SLA (stock_sla_reconciler.py) & 03 - Webhooks (payload_gatekeeper.py)
Demo : https://lextrust.cloud (donnees synthetiques de demonstration)
Message :
Bonjour l'equipe Transriver, j'ai mis en ligne une demonstration de controle des ruptures SLA, de reconciliation de flux et de validation de webhooks (https://lextrust.cloud, donnees synthetiques de demonstration). Je propose une intervention courte de 1 a 3 jours pour securiser vos flux operationnels et webhooks. Un point rapide cette semaine vous serait-il utile ?
TXT

timeout 2s ls -1 "$OUT_DIR"
echo "OK : 4 fiches de prospection generees dans $OUT_DIR."
