"use strict";

const MAX_ITEMS = 500;
const MAX_DISPLAY_ROWS = 25;

let lastTraceMsg = "TRACE:INIT";

function recordTrace(msg) {
  lastTraceMsg = String(msg).slice(0, 140);
  try {
    console.log("[LEXTRUST_TRACE]", lastTraceMsg);
  } catch (_e) {
    // Ignorer si la console est indisponible
  }
}

window.addEventListener("error", (event) => {
  const detail = event && event.message ? `${event.message} @${event.lineno || 0}` : "WINDOW_ERROR";
  recordTrace(`ERR:${detail}`);
  const metaEl = document.getElementById("demo-run-meta");
  if (metaEl) {
    metaEl.textContent = `TRACE ERR : ${lastTraceMsg}`;
    metaEl.style.color = "#fca5a5";
  }
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event && event.reason ? String(event.reason) : "UNHANDLED_REJECTION";
  recordTrace(`PROMISE_ERR:${reason}`);
  const metaEl = document.getElementById("demo-run-meta");
  if (metaEl) {
    metaEl.textContent = `TRACE PROMISE : ${lastTraceMsg}`;
    metaEl.style.color = "#fca5a5";
  }
});

const SAMPLES = {
  sku: [
    {
      sku: " sku-001 ",
      name: "Capteur optique industriel V2",
      quantity: 120,
      unit_price: "45.50",
      warehouse: "WH-NORTH"
    },
    {
      sku: "log.pack/042",
      name: "Pack logistique renforce 24u",
      quantity: 85,
      unit_price: 19.75,
      warehouse: "WH-CENTRAL"
    },
    {
      sku: "net-gw-009",
      name: "Passerelle reseau Edge 4G",
      quantity: 30,
      unit_price: "140.00",
      warehouse: "WH-SOUTH"
    },
    {
      sku: "pack-cable-018",
      name: "Faisceau de raccordement blinde",
      quantity: 50,
      unit_price: 12.5,
      warehouse: "WH-NORTH"
    }
  ],
  sla: {
    opening_stock: {
      "SKU-001": 120,
      "LOG-PACK-042": 85,
      "NET-GW-009": 30
    },
    movements: [
      {
        movement_id: "MOV-101",
        sku: "sku-001",
        movement_type: "INBOUND",
        quantity: 40,
        target_sla_hours: 12,
        actual_hours: 8.5
      },
      {
        movement_id: "MOV-102",
        sku: "LOG-PACK-042",
        movement_type: "OUTBOUND",
        quantity: 25,
        target_sla_hours: 24,
        actual_hours: 16.0
      },
      {
        movement_id: "MOV-103",
        sku: "NET-GW-009",
        movement_type: "DAMAGED",
        quantity: 3,
        target_sla_hours: 6,
        actual_hours: 4.0
      },
      {
        movement_id: "MOV-104",
        sku: "SKU-001",
        movement_type: "ADJUSTMENT",
        quantity: 10,
        target_sla_hours: 12,
        actual_hours: 9.0
      }
    ]
  },
  webhook: [
    {
      event_id: "evt-9001",
      event_type: "ORDER.CREATED",
      timestamp: "2026-12-11T10:15:00Z",
      data: { order_ref: "CMD-4410", sku: "SKU-001", qty: 12 }
    },
    {
      event_id: "evt-9002",
      event_type: "INVENTORY.STOCK_UPDATED",
      timestamp: "2026-12-11T10:18:20Z",
      data: { warehouse: "WH-NORTH", sku: "LOG-PACK-042", delta: -5 }
    },
    {
      event_id: "evt-9003",
      event_type: "SHIPMENT.DISPATCHED",
      timestamp: "2026-12-11T10:21:00Z",
      data: { shipment_ref: "EXP-882", sku: "NET-GW-009", qty: 2 }
    }
  ]
};

const BUSINESS_LABELS = {
  MISSING_SKU: "Identifiant article absent — ligne bloquee avant import ERP",
  DUPLICATE_SKU: "Doublon article detecte apres normalisation — risque d'ecrasement de stock",
  MISSING_NAME: "Libelle article manquant — fiche incomplete pour le catalogue",
  INVALID_QUANTITY: "Quantite non conforme — blocage pour eviter une ecriture erronnee",
  INVALID_UNIT_PRICE: "Prix unitaire invalide — blocage pour proteger la valorisation financiere",
  INVALID_RECORD: "Structure d'entree non conforme — ligne rejetee",
  UNKNOWN_MOVEMENT_TYPE: "Type de mouvement non reconnu — operation isolee pour controle",
  INVALID_MOVEMENT: "Mouvement mal forme — rejet avant mise a jour du stock",
  NEGATIVE_STOCK_PROJECTION: "Risque de rupture / stock negatif projete — expedition a bloquer",
  SLA_BREACH: "Depassement de delai SLA — alerte qualite de service operationnel",
  MALFORMED_EVENT: "Evenement webhook mal forme — rejet immediat",
  MISSING_OR_OVERSIZED_EVENT_ID: "Cle d'idempotence absente ou trop longue — evenement rejete",
  DUPLICATE_EVENT_ID: "Rejeu webhook en doublon neutralise — double execution evitee",
  MISSING_METADATA: "Metadonnees obligatoires absentes (type ou horodatage) — evenement rejete",
  INVALID_DATA_PAYLOAD: "Charge utile 'data' invalide — evenement rejete",
  INPUT_ERROR: "JSON d'entree invalide — correction requise avant execution"
};

function canonicalSku(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase().replace(/[._/\s]+/g, "-");
}

function parseNonNegativeFloat(val) {
  if (typeof val === "boolean" || val === null || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function formatClockNow() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function formatCurrency(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0,00";
  return num.toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatInt(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  return Math.round(num).toLocaleString("fr-FR");
}

function clampHealth(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function makeFinding(index, code, detail, severity) {
  const sev = severity === "critical" ? "critical" : "warn";
  const sevLabel = sev === "critical" ? "CRITIQUE" : "ALERTE";
  const biz = BUSINESS_LABELS[code] || "Anomalie detectee par le moteur de controle";
  return {
    severity: sev,
    text: `[#${index}] [${sevLabel}] ${biz} (${code}) — ${detail}`
  };
}

function runSkuDemo(records) {
  if (!Array.isArray(records)) {
    throw new Error("Entree SKU : un tableau JSON est attendu.");
  }
  if (records.length > MAX_ITEMS) {
    throw new Error(`Limite depassee (${records.length} > ${MAX_ITEMS} elements).`);
  }

  const seen = new Set();
  const validItems = [];
  const anomalies = [];
  const findings = [];
  let totalUnits = 0;
  let totalValue = 0;
  let blockedValue = 0;
  let criticalCount = 0;

  for (let i = 0; i < records.length; i += 1) {
    const row = records[i];
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      anomalies.push({ index: i, code: "INVALID_RECORD", message: "Entree non objet." });
      findings.push(makeFinding(i, "INVALID_RECORD", "Entree non objet.", "critical"));
      criticalCount += 1;
      continue;
    }

    const rawSku = typeof row.sku === "string" ? row.sku : "";
    const sku = canonicalSku(rawSku);
    const name = typeof row.name === "string" ? row.name.trim() : "";
    const qtyNum = Number(row.quantity);
    const priceNum = parseNonNegativeFloat(row.unit_price);
    const warehouse =
      typeof row.warehouse === "string" && row.warehouse.trim()
        ? row.warehouse.trim().toUpperCase()
        : "DEFAULT";

    const approxImpact =
      Number.isFinite(Math.abs(qtyNum)) && Number.isFinite(Number(row.unit_price)) && Number(row.unit_price) > 0
        ? Number((Math.abs(qtyNum) * Number(row.unit_price)).toFixed(2))
        : 0;

    if (!sku) {
      blockedValue = Number((blockedValue + approxImpact).toFixed(2));
      anomalies.push({ index: i, raw_sku: rawSku, code: "MISSING_SKU", message: "SKU absent apres normalisation." });
      findings.push(makeFinding(i, "MISSING_SKU", "SKU absent apres normalisation.", "critical"));
      criticalCount += 1;
      continue;
    }
    if (seen.has(sku)) {
      blockedValue = Number((blockedValue + approxImpact).toFixed(2));
      anomalies.push({ index: i, raw_sku: rawSku, code: "DUPLICATE_SKU", message: `Doublon SKU '${sku}'.` });
      findings.push(makeFinding(i, "DUPLICATE_SKU", `Doublon SKU '${sku}' bloque.`, "warn"));
      continue;
    }
    if (!name) {
      blockedValue = Number((blockedValue + approxImpact).toFixed(2));
      anomalies.push({ index: i, raw_sku: rawSku, code: "MISSING_NAME", message: `Nom manquant pour '${sku}'.` });
      findings.push(makeFinding(i, "MISSING_NAME", `Nom manquant pour '${sku}'.`, "warn"));
      continue;
    }
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      blockedValue = Number((blockedValue + approxImpact).toFixed(2));
      anomalies.push({ index: i, raw_sku: rawSku, code: "INVALID_QUANTITY", message: `Quantite invalide pour '${sku}'.` });
      findings.push(makeFinding(i, "INVALID_QUANTITY", `Quantite invalide pour '${sku}'.`, "critical"));
      criticalCount += 1;
      continue;
    }
    if (priceNum === null) {
      anomalies.push({ index: i, raw_sku: rawSku, code: "INVALID_UNIT_PRICE", message: `Prix unitaire invalide pour '${sku}'.` });
      findings.push(makeFinding(i, "INVALID_UNIT_PRICE", `Prix unitaire invalide pour '${sku}'.`, "critical"));
      criticalCount += 1;
      continue;
    }

    seen.add(sku);
    const lineTotal = Number((qtyNum * priceNum).toFixed(2));
    totalUnits += qtyNum;
    totalValue = Number((totalValue + lineTotal).toFixed(2));

    validItems.push({
      sku,
      raw_sku: rawSku,
      name,
      quantity: qtyNum,
      unit_price: priceNum,
      line_total: lineTotal,
      warehouse
    });
  }

  const healthPct =
    records.length > 0
      ? clampHealth(((validItems.length / records.length) * 100) - criticalCount * 15 - anomalies.length * 5)
      : 100;

  const verdict =
    anomalies.length === 0
      ? {
          level: "ok",
          healthPct: 100,
          impactBadge: "Bouclier actif · 0 fuite",
          title: "VERDICT : FLUX CATALOGUE CONFORME — PRET POUR INTEGRATION ERP",
          desc: `${validItems.length}/${records.length} lignes validees sans anomalie · ${formatCurrency(totalValue)} de valeur saine prete a l'injection.`,
          recommendation: "Action decideur : autoriser l'injection automatique vers l'ERP et le referentiel articles."
        }
      : {
          level: criticalCount > 0 ? "critical" : "warn",
          healthPct,
          impactBadge: `${anomalies.length} anomalie(s) interceptee(s)`,
          title:
            criticalCount > 0
              ? `VERDICT : ${criticalCount} ANOMALIE(S) CRITIQUE(S) INTERCEPTEE(S) AVANT ERP`
              : `VERDICT : ${anomalies.length} ECART(S) ISOLE(S) POUR CONTROLE`,
          desc: `${validItems.length} lignes retenues (${formatCurrency(totalValue)}) · ${anomalies.length} anomalie(s) isolee(s) (${formatCurrency(blockedValue)} d'exposition potentielle).`,
          recommendation: "Action decideur : bloquer l'ecriture ERP des lignes non conformes, isoler l'exposition et appliquer le flux assaini."
        };

  return {
    metricsText: `SKU · Valides: ${validItems.length}/${records.length} · Anomalies: ${anomalies.length} · Valeur validee: ${formatCurrency(totalValue)}`,
    verdict,
    simBase: {
      sampleSize: Math.max(1, records.length),
      anomalyRatio: records.length > 0 ? anomalies.length / records.length : 0,
      unitExposure:
        anomalies.length > 0
          ? Math.max(95, blockedValue / Math.max(1, anomalies.length))
          : Math.max(120, totalValue / Math.max(1, validItems.length)) * 0.08,
      minutesPerItem: 1.4
    },
    kpis: [
      { label: "Lignes analysees", value: String(records.length) },
      { label: "Articles valides", value: String(validItems.length) },
      { label: "Anomalies bloquees", value: String(anomalies.length) },
      { label: "Valeur stock validee", value: formatCurrency(totalValue) }
    ],
    findings,
    report: {
      valid_items: validItems,
      anomalies,
      summary: {
        input_records: records.length,
        valid_records: validItems.length,
        anomaly_records: anomalies.length,
        critical_anomalies: criticalCount,
        total_units: totalUnits,
        total_inventory_value: totalValue,
        exposed_or_blocked_value: blockedValue
      }
    }
  };
}

function runSlaDemo(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.movements)) {
    throw new Error("Entree Stock/SLA : objet avec tableau 'movements' attendu.");
  }
  const movements = payload.movements;
  if (movements.length > MAX_ITEMS) {
    throw new Error(`Limite depassee (${movements.length} > ${MAX_ITEMS} mouvements).`);
  }

  const stockMap = new Map();
  if (payload.opening_stock && typeof payload.opening_stock === "object") {
    const entries = Object.entries(payload.opening_stock);
    for (let i = 0; i < entries.length && i < MAX_ITEMS; i += 1) {
      const [k, v] = entries[i];
      const sku = canonicalSku(k);
      const qty = Number(v);
      if (sku && Number.isFinite(qty)) {
        stockMap.set(sku, qty);
      }
    }
  }

  const allowedTypes = new Set(["INBOUND", "OUTBOUND", "ADJUSTMENT", "DAMAGED"]);
  const reconciled = [];
  const anomalies = [];
  const findings = [];
  let slaChecked = 0;
  let slaMet = 0;
  let slaBreached = 0;
  let criticalCount = 0;

  for (let i = 0; i < movements.length; i += 1) {
    const mov = movements[i];
    if (!mov || typeof mov !== "object") {
      anomalies.push({ index: i, code: "INVALID_MOVEMENT", message: "Mouvement non objet." });
      findings.push(makeFinding(i, "INVALID_MOVEMENT", "Mouvement non objet.", "critical"));
      criticalCount += 1;
      continue;
    }
    const movId = typeof mov.movement_id === "string" && mov.movement_id.trim() ? mov.movement_id.trim() : `MOV-${i}`;
    const sku = canonicalSku(mov.sku);
    const mType = typeof mov.movement_type === "string" ? mov.movement_type.trim().toUpperCase() : "";
    const qty = Number(mov.quantity);
    const targetSla = Number(mov.target_sla_hours);
    const actualHours = Number(mov.actual_hours);

    if (!sku || !allowedTypes.has(mType)) {
      anomalies.push({ index: i, code: "UNKNOWN_MOVEMENT_TYPE", message: `${movId} : type '${mType || "N/A"}' non supporte.` });
      findings.push(makeFinding(i, "UNKNOWN_MOVEMENT_TYPE", `${movId} : type '${mType || "N/A"}' non supporte.`, "warn"));
      continue;
    }
    if (!Number.isFinite(qty)) {
      anomalies.push({ index: i, code: "INVALID_QUANTITY", message: `${movId} : quantite invalide.` });
      findings.push(makeFinding(i, "INVALID_QUANTITY", `${movId} : quantite invalide.`, "critical"));
      criticalCount += 1;
      continue;
    }

    const currentStock = stockMap.get(sku) ?? 0;
    const delta = mType === "INBOUND" ? Math.abs(qty) : mType === "OUTBOUND" || mType === "DAMAGED" ? -Math.abs(qty) : qty;
    const projected = currentStock + delta;

    if (projected < 0) {
      anomalies.push({
        index: i,
        code: "NEGATIVE_STOCK_PROJECTION",
        message: `${movId} (${sku}) : projection negative (${projected}).`
      });
      findings.push(makeFinding(i, "NEGATIVE_STOCK_PROJECTION", `${movId} (${sku}) : projection negative (${projected}).`, "critical"));
      criticalCount += 1;
      continue;
    }

    stockMap.set(sku, projected);
    let slaStatus = "N/A";
    if (Number.isFinite(targetSla) && targetSla > 0 && Number.isFinite(actualHours) && actualHours >= 0) {
      slaChecked += 1;
      if (actualHours <= targetSla) {
        slaMet += 1;
        slaStatus = "MET";
      } else {
        slaBreached += 1;
        slaStatus = "BREACHED";
        anomalies.push({
          index: i,
          code: "SLA_BREACH",
          message: `${movId} (${sku}) : delai ${actualHours}h > SLA ${targetSla}h.`
        });
        findings.push(makeFinding(i, "SLA_BREACH", `${movId} (${sku}) : delai ${actualHours}h > SLA ${targetSla}h.`, "warn"));
      }
    }

    reconciled.push({
      movement_id: movId,
      sku,
      movement_type: mType,
      delta_qty: delta,
      projected_stock: projected,
      sla_status: slaStatus
    });
  }

  const slaPct = slaChecked > 0 ? Number(((slaMet / slaChecked) * 100).toFixed(1)) : 100.0;
  const healthPct = clampHealth(slaPct - criticalCount * 25 - slaBreached * 10);
  const finalStockObj = {};
  for (const [k, v] of stockMap.entries()) {
    finalStockObj[k] = v;
  }

  const verdict =
    anomalies.length === 0
      ? {
          level: "ok",
          healthPct: 100,
          impactBadge: `SLA ${slaPct}% · 0 rupture`,
          title: `VERDICT : STOCK & SLA SOUS CONTROLE (${slaPct}% CONFORMITE)`,
          desc: `${reconciled.length}/${movements.length} mouvements reconcilies · Aucune rupture de stock projetee ni depassement SLA.`,
          recommendation: "Action decideur : maintenir la cadence logistique et publier les soldes consolides au WMS."
        }
      : {
          level: criticalCount > 0 ? "critical" : "warn",
          healthPct,
          impactBadge: `${anomalies.length} alerte(s) stock/SLA`,
          title:
            criticalCount > 0
              ? `VERDICT : RISQUE RUPTURE STOCK / ECART SLA (${anomalies.length} ALERTE(S))`
              : `VERDICT : ${anomalies.length} DEPASSEMENT(S) SLA DETECTE(S) (${slaPct}% CONFORMITE)`,
          desc: `${reconciled.length}/${movements.length} mouvements reconcilies · ${criticalCount} projection(s) negative(s) bloquee(s).`,
          recommendation: "Action decideur : bloquer les sorties en stock negatif, reallouer l'entrepot et traiter les alertes SLA."
        };

  return {
    metricsText: `SLA · Reconcilies: ${reconciled.length}/${movements.length} · Conformite SLA: ${slaPct}% · Ecarts: ${anomalies.length}`,
    verdict,
    simBase: {
      sampleSize: Math.max(1, movements.length),
      anomalyRatio: movements.length > 0 ? anomalies.length / movements.length : 0,
      unitExposure: anomalies.length > 0 ? 185 : 38,
      minutesPerItem: 1.8
    },
    kpis: [
      { label: "Mouvements recus", value: String(movements.length) },
      { label: "Reconcilies", value: String(reconciled.length) },
      { label: "Conformite SLA", value: `${slaPct}%` },
      { label: "Ecarts & alertes", value: String(anomalies.length) }
    ],
    findings,
    report: {
      movements: reconciled,
      final_stock_by_sku: finalStockObj,
      anomalies,
      summary: {
        input_movements: movements.length,
        reconciled_movements: reconciled.length,
        anomaly_count: anomalies.length,
        critical_anomalies: criticalCount,
        sla_checked: slaChecked,
        sla_met: slaMet,
        sla_breached: slaBreached,
        sla_compliance_pct: slaPct
      }
    }
  };
}

function runWebhookDemo(events) {
  if (!Array.isArray(events)) {
    throw new Error("Entree Webhook : un tableau JSON d'evenements est attendu.");
  }
  if (events.length > MAX_ITEMS) {
    throw new Error(`Limite depassee (${events.length} > ${MAX_ITEMS} evenements).`);
  }

  const seenIds = new Set();
  const accepted = [];
  const rejections = [];
  const findings = [];
  let criticalCount = 0;

  for (let i = 0; i < events.length; i += 1) {
    const evt = events[i];
    if (!evt || typeof evt !== "object" || Array.isArray(evt)) {
      rejections.push({ index: i, code: "MALFORMED_EVENT", message: "Evenement non objet." });
      findings.push(makeFinding(i, "MALFORMED_EVENT", "Evenement non objet.", "critical"));
      criticalCount += 1;
      continue;
    }

    const eventId = typeof evt.event_id === "string" ? evt.event_id.trim() : "";
    const eventType = typeof evt.event_type === "string" ? evt.event_type.trim() : "";
    const timestamp = typeof evt.timestamp === "string" ? evt.timestamp.trim() : "";
    const dataObj = evt.data;

    if (!eventId || eventId.length > 128) {
      rejections.push({ index: i, code: "MISSING_OR_OVERSIZED_EVENT_ID", message: "event_id absent ou trop long." });
      findings.push(makeFinding(i, "MISSING_OR_OVERSIZED_EVENT_ID", "event_id absent ou trop long.", "critical"));
      criticalCount += 1;
      continue;
    }
    if (seenIds.has(eventId)) {
      rejections.push({ index: i, code: "DUPLICATE_EVENT_ID", message: `Doublon rejete (idempotence) : '${eventId}'.` });
      findings.push(makeFinding(i, "DUPLICATE_EVENT_ID", `Doublon rejete (idempotence) : '${eventId}'.`, "warn"));
      continue;
    }
    if (!eventType || !timestamp) {
      rejections.push({ index: i, code: "MISSING_METADATA", message: `${eventId} : event_type ou timestamp manquant.` });
      findings.push(makeFinding(i, "MISSING_METADATA", `${eventId} : event_type ou timestamp manquant.`, "warn"));
      continue;
    }
    if (!dataObj || typeof dataObj !== "object" || Array.isArray(dataObj)) {
      rejections.push({ index: i, code: "INVALID_DATA_PAYLOAD", message: `${eventId} : champ 'data' invalide.` });
      findings.push(makeFinding(i, "INVALID_DATA_PAYLOAD", `${eventId} : champ 'data' invalide.`, "critical"));
      criticalCount += 1;
      continue;
    }

    seenIds.add(eventId);
    accepted.push({
      event_id: eventId,
      event_type: eventType,
      timestamp,
      data_keys: Object.keys(dataObj)
    });
  }

  const rate = events.length > 0 ? Math.round((accepted.length / events.length) * 100) : 0;
  const healthPct = clampHealth(rate - criticalCount * 15 - rejections.length * 5);
  const verdict =
    rejections.length === 0
      ? {
          level: "ok",
          healthPct: 100,
          impactBadge: "Idempotence 100% · 0 doublon",
          title: "VERDICT : 100% DES EVENEMENTS VALIDES & IDEMPOTENTS",
          desc: `${accepted.length}/${events.length} webhooks acceptes sans doublon ni charge invalide.`,
          recommendation: "Action decideur : transmettre les evenements verifies aux consommateurs metiers en toute securite."
        }
      : {
          level: criticalCount > 0 ? "critical" : "warn",
          healthPct,
          impactBadge: `${rejections.length} evenement(s) bloque(s)`,
          title: `VERDICT : ${rejections.length} EVENEMENT(S) BLOQUE(S) PAR LE GARDE-FOU (${rate}% ACCEPTES)`,
          desc: `${accepted.length} evenement(s) transmis · ${rejections.length} rejet(s) / doublon(s) neutralise(s) avant traitement.`,
          recommendation: "Action decideur : conserver le filtrage idempotent actif et auditer les emetteurs de payloads invalides."
        };

  return {
    metricsText: `WEBHOOK · Acceptes: ${accepted.length}/${events.length} · Rejetes: ${rejections.length} · Taux: ${rate}%`,
    verdict,
    simBase: {
      sampleSize: Math.max(1, events.length),
      anomalyRatio: events.length > 0 ? rejections.length / events.length : 0,
      unitExposure: rejections.length > 0 ? 140 : 25,
      minutesPerItem: 0.9
    },
    kpis: [
      { label: "Evenements recus", value: String(events.length) },
      { label: "Acceptes (idempotents)", value: String(accepted.length) },
      { label: "Rejetes / doublons", value: String(rejections.length) },
      { label: "Taux d'acceptation", value: `${rate}%` }
    ],
    findings,
    report: {
      accepted_events: accepted,
      rejections,
      summary: {
        input_events: events.length,
        accepted_events: accepted.length,
        rejected_events: rejections.length,
        critical_rejections: criticalCount
      }
    }
  };
}

function buildAnomalySample(mode) {
  if (mode === "sku") {
    return [
      ...SAMPLES.sku,
      { sku: "SKU-001", name: "Doublon normalise injecte", quantity: 8, unit_price: 45.5, warehouse: "WH-NORTH" },
      { sku: "sku-neg", name: "Quantite negative injectee", quantity: -12, unit_price: 25.0, warehouse: "WH-SOUTH" },
      { sku: "sku-err-price", name: "Prix corrompu injecte", quantity: 10, unit_price: "CORRUPTED", warehouse: "WH-CENTRAL" },
      { sku: "   ", name: "Ligne sans identifiant SKU", quantity: 5, unit_price: 15.0, warehouse: "WH-NORTH" }
    ];
  }
  if (mode === "sla") {
    return {
      opening_stock: { ...SAMPLES.sla.opening_stock },
      movements: [
        ...SAMPLES.sla.movements,
        { movement_id: "MOV-205", sku: "LOG-PACK-042", movement_type: "OUTBOUND", quantity: 20, target_sla_hours: 12, actual_hours: 26.5 },
        { movement_id: "MOV-999", sku: "SKU-001", movement_type: "OUTBOUND", quantity: 9999, target_sla_hours: 4, actual_hours: 12.0 }
      ]
    };
  }
  return [
    ...SAMPLES.webhook,
    { event_id: "evt-9001", event_type: "ORDER.CREATED", timestamp: "2026-12-11T10:30:00Z", data: { replay: true } },
    { event_id: "", event_type: "ORDER.CREATED", timestamp: "2026-12-11T10:31:00Z", data: { order_ref: "CMD-9999" } },
    { event_id: "evt-9009", event_type: "ORDER.CREATED", timestamp: "2026-12-11T10:32:00Z", data: "INVALID_PAYLOAD" }
  ];
}

function buildSanitizedSample(mode) {
  if (mode === "sku") {
    return SAMPLES.sku;
  }
  if (mode === "sla") {
    return {
      opening_stock: { ...SAMPLES.sla.opening_stock },
      movements: SAMPLES.sla.movements
    };
  }
  return SAMPLES.webhook;
}

function renderVerdict(bannerEl, titleEl, descEl, recEl, impactEl, scoreEl, barEl, verdict) {
  if (!bannerEl || !titleEl || !descEl || !verdict) return;
  const pct = clampHealth(verdict.healthPct ?? 100);
  bannerEl.classList.remove("is-warn", "is-critical");
  if (verdict.level === "critical") {
    bannerEl.classList.add("is-critical");
  } else if (verdict.level === "warn") {
    bannerEl.classList.add("is-warn");
  }
  titleEl.textContent = verdict.title;
  descEl.textContent = verdict.desc;
  if (recEl) {
    recEl.textContent = verdict.recommendation || "Action decideur : controle actif.";
  }
  if (impactEl) {
    impactEl.textContent = verdict.impactBadge || "Bouclier actif";
  }
  if (scoreEl) {
    scoreEl.textContent = `Sante : ${pct}%`;
  }
  if (barEl) {
    barEl.style.width = `${pct}%`;
  }
}

function renderKpis(container, kpis) {
  if (!container) return;
  const nodes = [];
  for (let i = 0; i < kpis.length && i < 8; i += 1) {
    const item = kpis[i];
    const card = document.createElement("div");
    card.className = "kpi-card";

    const lbl = document.createElement("div");
    lbl.className = "kpi-label";
    lbl.textContent = item.label;

    const val = document.createElement("div");
    val.className = "kpi-value";
    val.textContent = item.value;

    card.appendChild(lbl);
    card.appendChild(val);
    nodes.push(card);
  }
  container.replaceChildren(...nodes);
}

function renderFindings(container, findings) {
  if (!container) return;
  const nodes = [];

  if (!findings || findings.length === 0) {
    const okItem = document.createElement("li");
    okItem.className = "finding-item finding-ok";
    okItem.textContent = "Aucune anomalie ni rejet detecte — flux conforme aux regles de controle.";
    nodes.push(okItem);
    container.replaceChildren(...nodes);
    return;
  }

  const limit = Math.min(findings.length, MAX_DISPLAY_ROWS);
  for (let i = 0; i < limit; i += 1) {
    const item = findings[i];
    const li = document.createElement("li");
    li.className = item && item.severity === "critical" ? "finding-item finding-critical" : "finding-item";
    li.textContent = typeof item === "string" ? item : item.text;
    nodes.push(li);
  }

  if (findings.length > MAX_DISPLAY_ROWS) {
    const more = document.createElement("li");
    more.className = "finding-item";
    more.textContent = `... ${findings.length - MAX_DISPLAY_ROWS} elements supplementaires masques (voir JSON).`;
    nodes.push(more);
  }

  container.replaceChildren(...nodes);
}

document.addEventListener("DOMContentLoaded", () => {
  const modeSelect = document.getElementById("demo-mode");
  const engineCardSku = document.getElementById("engine-card-sku");
  const engineCardSla = document.getElementById("engine-card-sla");
  const engineCardWebhook = document.getElementById("engine-card-webhook");
  const scenarioNominalBtn = document.getElementById("scenario-nominal-btn");
  const scenarioIncidentBtn = document.getElementById("scenario-incident-btn");
  const scenarioSanitizedBtn = document.getElementById("scenario-sanitized-btn");
  const injectBtn = document.getElementById("inject-anomaly-btn");
  const resetBtn = document.getElementById("reset-sample-btn");
  const toggleJsonBtn = document.getElementById("toggle-json-btn");
  const jsonSectionEl = document.getElementById("json-section");
  const verdictBannerEl = document.getElementById("demo-verdict");
  const verdictTitleEl = document.getElementById("demo-verdict-title");
  const verdictDescEl = document.getElementById("demo-verdict-desc");
  const verdictRecEl = document.getElementById("demo-recommendation");
  const impactBadgeEl = document.getElementById("demo-impact-badge");
  const healthScoreEl = document.getElementById("demo-health-score");
  const healthBarEl = document.getElementById("demo-health-bar");
  const metricsEl = document.getElementById("demo-metrics");
  const runMetaEl = document.getElementById("demo-run-meta");
  const kpiGridEl = document.getElementById("demo-kpi-grid");
  const anomaliesEl = document.getElementById("demo-anomalies");
  const simRangeEl = document.getElementById("sim-volume-range");
  const simVolValEl = document.getElementById("sim-volume-val");
  const simProtectedEl = document.getElementById("sim-protected-val");
  const simHoursEl = document.getElementById("sim-hours-saved");
  const presetBtns = Array.from(document.querySelectorAll(".sim-preset-btn"));
  const inputEl = document.getElementById("demo-input");
  const outputEl = document.getElementById("demo-output");

  recordTrace(
    `DOM_READY:sku=${Boolean(engineCardSku)},sla=${Boolean(engineCardSla)},wh=${Boolean(engineCardWebhook)},mode=${Boolean(modeSelect)}`
  );

  if (!modeSelect || !resetBtn || !metricsEl || !inputEl || !outputEl) {
    recordTrace("MISSING_CORE_DOM");
    return;
  }

  let runCount = 0;
  let lastSimBase = {
    sampleSize: 4,
    anomalyRatio: 0,
    unitExposure: 45,
    minutesPerItem: 1.4
  };

  function syncEngineCards(mode) {
    const normalized = mode === "sla" || mode === "webhook" ? mode : "sku";
    const map = [
      { key: "sku", card: engineCardSku },
      { key: "sla", card: engineCardSla },
      { key: "webhook", card: engineCardWebhook }
    ];
    const activeFlags = [];
    for (const item of map) {
      if (!item.card) continue;
      const selected = item.key === normalized;
      item.card.classList.remove("is-selected");
      if (selected) {
        item.card.classList.add("is-selected");
      }
      item.card.setAttribute("aria-pressed", selected ? "true" : "false");
      activeFlags.push(`${item.key}:${item.card.classList.contains("is-selected") ? 1 : 0}`);
    }
    recordTrace(`SYNC:${normalized}[${activeFlags.join(",")}]`);
  }

  function syncPresetButtons(monthlyVol) {
    for (const btn of presetBtns) {
      const targetVol = Number(btn.getAttribute("data-vol") || "0");
      const active = targetVol === monthlyVol;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  function selectEngine(mode, actionLabel) {
    const normalized = mode === "sla" || mode === "webhook" ? mode : "sku";
    recordTrace(`SELECT_ENGINE:target=${normalized},action=${actionLabel || "N/A"}`);
    modeSelect.value = normalized;
    syncEngineCards(normalized);
    setActiveScenario(scenarioNominalBtn);
    loadSample(normalized);
    executeCurrent(actionLabel || "CHANGEMENT MOTEUR");
  }

  function updateSimulator() {
    if (!simRangeEl) return;
    const monthlyVol = Math.max(1000, Math.min(100000, Number(simRangeEl.value) || 10000));
    syncPresetButtons(monthlyVol);
    const effectiveRatio = Math.max(0.06, lastSimBase.anomalyRatio);
    const projectedIncidents = monthlyVol * effectiveRatio;
    const protectedAmount = projectedIncidents * lastSimBase.unitExposure;
    const hoursSaved = (monthlyVol * lastSimBase.minutesPerItem) / 60;

    if (simVolValEl) {
      simVolValEl.textContent = `${formatInt(monthlyVol)} flux / mois`;
    }
    if (simProtectedEl) {
      simProtectedEl.textContent = `${formatCurrency(protectedAmount)} / mois`;
    }
    if (simHoursEl) {
      simHoursEl.textContent = `${hoursSaved.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h / mois`;
    }
  }

  function setActiveScenario(activeBtn) {
    const buttons = [scenarioNominalBtn, scenarioIncidentBtn, scenarioSanitizedBtn];
    for (const btn of buttons) {
      if (!btn) continue;
      const isTarget = btn === activeBtn;
      btn.classList.toggle("is-active", isTarget);
      btn.setAttribute("aria-pressed", isTarget ? "true" : "false");
    }
  }

  function updateRunMeta(actionLabel, ok) {
    runCount += 1;
    const ts = formatClockNow();
    if (runMetaEl) {
      runMetaEl.textContent = `Exec : ${runCount} · ${actionLabel} · ${ts} · ${lastTraceMsg}`;
      runMetaEl.style.color = ok ? "#93c5fd" : "#fca5a5";
    }
  }

  function loadSample(mode) {
    const sample = SAMPLES[mode] ?? SAMPLES.sku;
    inputEl.value = JSON.stringify(sample, null, 2);
  }

  function executeCurrent(actionLabel) {
    const mode = modeSelect.value;
    syncEngineCards(mode);
    try {
      const parsed = JSON.parse(inputEl.value);
      let outcome;
      if (mode === "sku") {
        outcome = runSkuDemo(parsed);
      } else if (mode === "sla") {
        outcome = runSlaDemo(parsed);
      } else {
        outcome = runWebhookDemo(parsed);
      }
      renderVerdict(
        verdictBannerEl,
        verdictTitleEl,
        verdictDescEl,
        verdictRecEl,
        impactBadgeEl,
        healthScoreEl,
        healthBarEl,
        outcome.verdict
      );
      metricsEl.textContent = outcome.metricsText;
      renderKpis(kpiGridEl, outcome.kpis);
      renderFindings(anomaliesEl, outcome.findings);
      outputEl.textContent = JSON.stringify(outcome.report, null, 2);
      if (outcome.simBase) {
        lastSimBase = outcome.simBase;
      }
      updateSimulator();
      updateRunMeta(actionLabel || "AUTO-CONTROLE", true);
    } catch (err) {
      const msg = err && err.message ? err.message : "Erreur d'execution JSON.";
      recordTrace(`EXEC_ERR:${msg}`);
      renderVerdict(
        verdictBannerEl,
        verdictTitleEl,
        verdictDescEl,
        verdictRecEl,
        impactBadgeEl,
        healthScoreEl,
        healthBarEl,
        {
          level: "critical",
          healthPct: 0,
          impactBadge: "Erreur JSON",
          title: "VERDICT : ECHEC D'ANALYSE — JSON INVALIDE",
          desc: msg,
          recommendation: "Action decideur : corriger la syntaxe JSON d'entree pour relancer l'analyse."
        }
      );
      metricsEl.textContent = `Erreur : ${msg}`;
      renderKpis(kpiGridEl, []);
      renderFindings(anomaliesEl, [makeFinding(0, "INPUT_ERROR", msg, "critical")]);
      outputEl.textContent = JSON.stringify({ error: msg }, null, 2);
      updateSimulator();
      updateRunMeta(actionLabel || "AUTO-CONTROLE", false);
    }
  }

  if (engineCardSku) {
    engineCardSku.addEventListener("click", () => {
      recordTrace("CLICK:sku");
      selectEngine("sku", "SELECTION MOTEUR SKU");
    });
  }
  if (engineCardSla) {
    engineCardSla.addEventListener("click", () => {
      recordTrace("CLICK:sla");
      selectEngine("sla", "SELECTION MOTEUR STOCK/SLA");
    });
  }
  if (engineCardWebhook) {
    engineCardWebhook.addEventListener("click", () => {
      recordTrace("CLICK:webhook");
      selectEngine("webhook", "SELECTION MOTEUR WEBHOOK");
    });
  }

  if (simRangeEl) {
    simRangeEl.addEventListener("input", () => {
      updateSimulator();
    });
  }

  for (const btn of presetBtns) {
    btn.addEventListener("click", () => {
      if (!simRangeEl) return;
      const vol = Number(btn.getAttribute("data-vol") || "10000");
      simRangeEl.value = String(Math.max(1000, Math.min(100000, vol)));
      updateSimulator();
    });
  }

  if (scenarioNominalBtn) {
    scenarioNominalBtn.addEventListener("click", () => {
      setActiveScenario(scenarioNominalBtn);
      loadSample(modeSelect.value);
      executeCurrent("SCENARIO FLUX NOMINAL");
    });
  }

  if (scenarioIncidentBtn) {
    scenarioIncidentBtn.addEventListener("click", () => {
      setActiveScenario(scenarioIncidentBtn);
      inputEl.value = JSON.stringify(buildAnomalySample(modeSelect.value), null, 2);
      executeCurrent("SCENARIO INCIDENT CRITIQUE");
    });
  }

  if (scenarioSanitizedBtn) {
    scenarioSanitizedBtn.addEventListener("click", () => {
      setActiveScenario(scenarioSanitizedBtn);
      inputEl.value = JSON.stringify(buildSanitizedSample(modeSelect.value), null, 2);
      executeCurrent("SCENARIO FLUX ASSAINI");
    });
  }

  if (toggleJsonBtn && jsonSectionEl) {
    toggleJsonBtn.addEventListener("click", () => {
      jsonSectionEl.classList.toggle("is-collapsed");
    });
  }

  inputEl.addEventListener("change", () => {
    executeCurrent("MISE A JOUR JSON");
  });

  modeSelect.addEventListener("change", () => {
    recordTrace(`CHANGE_SELECT:${modeSelect.value}`);
    selectEngine(modeSelect.value, "CHANGEMENT MOTEUR");
  });

  if (injectBtn) {
    injectBtn.addEventListener("click", () => {
      setActiveScenario(scenarioIncidentBtn);
      inputEl.value = JSON.stringify(buildAnomalySample(modeSelect.value), null, 2);
      executeCurrent("INJECTION CAS TEST");
    });
  }

  resetBtn.addEventListener("click", () => {
    setActiveScenario(scenarioSanitizedBtn);
    inputEl.value = JSON.stringify(buildSanitizedSample(modeSelect.value), null, 2);
    executeCurrent("REINITIALISATION");
  });

  syncEngineCards(modeSelect.value);
  setActiveScenario(scenarioNominalBtn);
  loadSample(modeSelect.value);
  executeCurrent("INITIALISATION");
});
