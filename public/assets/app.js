"use strict";

const MAX_ITEMS = 500;
const MAX_DISPLAY_ROWS = 25;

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
      name: "Faisceau de raccordement blindé",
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
  MISSING_SKU: "Identifiant article absent — ligne bloquée avant import ERP",
  DUPLICATE_SKU: "Doublon article détecté après normalisation — risque d'écrasement de stock",
  MISSING_NAME: "Libellé article manquant — fiche incomplète pour le catalogue",
  INVALID_QUANTITY: "Quantité non conforme — blocage pour éviter une écriture erronée",
  INVALID_UNIT_PRICE: "Prix unitaire invalide — blocage pour protéger la valorisation financière",
  INVALID_RECORD: "Structure d'entrée non conforme — ligne rejetée",
  UNKNOWN_MOVEMENT_TYPE: "Type de mouvement non reconnu — opération isolée pour contrôle",
  INVALID_MOVEMENT: "Mouvement mal formé — rejet avant mise à jour du stock",
  NEGATIVE_STOCK_PROJECTION: "Risque de rupture / stock négatif projeté — expédition à bloquer",
  SLA_BREACH: "Dépassement de délai SLA — alerte qualité de service opérationnel",
  MALFORMED_EVENT: "Événement webhook mal formé — rejet immédiat",
  MISSING_OR_OVERSIZED_EVENT_ID: "Clé d'idempotence absente ou trop longue — événement rejeté",
  DUPLICATE_EVENT_ID: "Rejeu webhook en doublon neutralisé — double exécution évitée",
  MISSING_METADATA: "Métadonnées obligatoires absentes (type ou horodatage) — événement rejeté",
  INVALID_DATA_PAYLOAD: "Charge utile 'data' invalide — événement rejeté",
  INPUT_ERROR: "JSON d'entrée invalide — correction requise avant exécution"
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
  if (!Number.isFinite(num)) return "0.00";
  return num.toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function makeFinding(index, code, detail, severity) {
  const sev = severity === "critical" ? "critical" : "warn";
  const sevLabel = sev === "critical" ? "CRITIQUE" : "ALERTE";
  const biz = BUSINESS_LABELS[code] || "Anomalie détectée par le moteur de contrôle";
  return {
    severity: sev,
    text: `[#${index}] [${sevLabel}] ${biz} (${code}) — ${detail}`
  };
}

function runSkuDemo(records) {
  if (!Array.isArray(records)) {
    throw new Error("Entrée SKU : un tableau JSON est attendu.");
  }
  if (records.length > MAX_ITEMS) {
    throw new Error(`Limite dépassée (${records.length} > ${MAX_ITEMS} éléments).`);
  }

  const seen = new Set();
  const validItems = [];
  const anomalies = [];
  const findings = [];
  let totalUnits = 0;
  let totalValue = 0;
  let criticalCount = 0;

  for (let i = 0; i < records.length; i += 1) {
    const row = records[i];
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      anomalies.push({ index: i, code: "INVALID_RECORD", message: "Entrée non objet." });
      findings.push(makeFinding(i, "INVALID_RECORD", "Entrée non objet.", "critical"));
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

    if (!sku) {
      anomalies.push({ index: i, raw_sku: rawSku, code: "MISSING_SKU", message: "SKU absent après normalisation." });
      findings.push(makeFinding(i, "MISSING_SKU", "SKU absent après normalisation.", "critical"));
      criticalCount += 1;
      continue;
    }
    if (seen.has(sku)) {
      anomalies.push({ index: i, raw_sku: rawSku, code: "DUPLICATE_SKU", message: `Doublon SKU '${sku}'.` });
      findings.push(makeFinding(i, "DUPLICATE_SKU", `Doublon SKU '${sku}' bloqué.`, "warn"));
      continue;
    }
    if (!name) {
      anomalies.push({ index: i, raw_sku: rawSku, code: "MISSING_NAME", message: `Nom manquant pour '${sku}'.` });
      findings.push(makeFinding(i, "MISSING_NAME", `Nom manquant pour '${sku}'.`, "warn"));
      continue;
    }
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      anomalies.push({ index: i, raw_sku: rawSku, code: "INVALID_QUANTITY", message: `Quantité invalide pour '${sku}'.` });
      findings.push(makeFinding(i, "INVALID_QUANTITY", `Quantité invalide pour '${sku}'.`, "critical"));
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

  const verdict =
    anomalies.length === 0
      ? {
          level: "ok",
          title: "VERDICT : FLUX CATALOGUE CONFORME — PRÊT POUR INTÉGRATION ERP",
          desc: `${validItems.length}/${records.length} lignes validées sans anomalie · ${formatCurrency(totalValue)} de stock validé.`
        }
      : {
          level: criticalCount > 0 ? "critical" : "warn",
          title:
            criticalCount > 0
              ? `VERDICT : ${criticalCount} ANOMALIE(S) CRITIQUE(S) INTERCEPTÉE(S) AVANT ERP`
              : `VERDICT : ${anomalies.length} ÉCART(S) ISOLÉ(S) POUR CONTRÔLE`,
          desc: `${validItems.length} lignes saines retenues · ${anomalies.length} ligne(s) bloquée(s) ou signalée(s) sur ${formatCurrency(totalValue)} validés.`
        };

  return {
    metricsText: `SKU · Valides: ${validItems.length}/${records.length} · Anomalies: ${anomalies.length} · Valeur validée: ${formatCurrency(totalValue)}`,
    verdict,
    kpis: [
      { label: "Lignes analysées", value: String(records.length) },
      { label: "Articles validés", value: String(validItems.length) },
      { label: "Anomalies bloquées", value: String(anomalies.length) },
      { label: "Valeur stock validée", value: formatCurrency(totalValue) }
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
        total_inventory_value: totalValue
      }
    }
  };
}

function runSlaDemo(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.movements)) {
    throw new Error("Entrée Stock/SLA : objet avec tableau 'movements' attendu.");
  }
  const movements = payload.movements;
  if (movements.length > MAX_ITEMS) {
    throw new Error(`Limite dépassée (${movements.length} > ${MAX_ITEMS} mouvements).`);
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
      anomalies.push({ index: i, code: "UNKNOWN_MOVEMENT_TYPE", message: `${movId} : type '${mType || "N/A"}' non supporté.` });
      findings.push(makeFinding(i, "UNKNOWN_MOVEMENT_TYPE", `${movId} : type '${mType || "N/A"}' non supporté.`, "warn"));
      continue;
    }
    if (!Number.isFinite(qty)) {
      anomalies.push({ index: i, code: "INVALID_QUANTITY", message: `${movId} : quantité invalide.` });
      findings.push(makeFinding(i, "INVALID_QUANTITY", `${movId} : quantité invalide.`, "critical"));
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
        message: `${movId} (${sku}) : projection négative (${projected}).`
      });
      findings.push(makeFinding(i, "NEGATIVE_STOCK_PROJECTION", `${movId} (${sku}) : projection négative (${projected}).`, "critical"));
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
          message: `${movId} (${sku}) : délai ${actualHours}h > SLA ${targetSla}h.`
        });
        findings.push(makeFinding(i, "SLA_BREACH", `${movId} (${sku}) : délai ${actualHours}h > SLA ${targetSla}h.`, "warn"));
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
  const finalStockObj = {};
  for (const [k, v] of stockMap.entries()) {
    finalStockObj[k] = v;
  }

  const verdict =
    anomalies.length === 0
      ? {
          level: "ok",
          title: `VERDICT : STOCK & SLA SOUS CONTRÔLE (${slaPct}% CONFORMITÉ)`,
          desc: `${reconciled.length}/${movements.length} mouvements réconciliés · Aucune rupture de stock projetée ni dépassement SLA.`
        }
      : {
          level: criticalCount > 0 ? "critical" : "warn",
          title:
            criticalCount > 0
              ? `VERDICT : RISQUE RUPTURE STOCK / ÉCART SLA (${anomalies.length} ALERTE(S))`
              : `VERDICT : ${anomalies.length} DÉPASSEMENT(S) SLA DÉTECTÉ(S) (${slaPct}% CONFORMITÉ)`,
          desc: `${reconciled.length}/${movements.length} mouvements réconciliés · ${criticalCount} projection(s) négative(s) bloquée(s).`
        };

  return {
    metricsText: `SLA · Réconciliés: ${reconciled.length}/${movements.length} · Conformité SLA: ${slaPct}% · Écarts: ${anomalies.length}`,
    verdict,
    kpis: [
      { label: "Mouvements reçus", value: String(movements.length) },
      { label: "Réconciliés", value: String(reconciled.length) },
      { label: "Conformité SLA", value: `${slaPct}%` },
      { label: "Écarts & alertes", value: String(anomalies.length) }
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
    throw new Error("Entrée Webhook : un tableau JSON d'événements est attendu.");
  }
  if (events.length > MAX_ITEMS) {
    throw new Error(`Limite dépassée (${events.length} > ${MAX_ITEMS} événements).`);
  }

  const seenIds = new Set();
  const accepted = [];
  const rejections = [];
  const findings = [];
  let criticalCount = 0;

  for (let i = 0; i < events.length; i += 1) {
    const evt = events[i];
    if (!evt || typeof evt !== "object" || Array.isArray(evt)) {
      rejections.push({ index: i, code: "MALFORMED_EVENT", message: "Événement non objet." });
      findings.push(makeFinding(i, "MALFORMED_EVENT", "Événement non objet.", "critical"));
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
      rejections.push({ index: i, code: "DUPLICATE_EVENT_ID", message: `Doublon rejeté (idempotence) : '${eventId}'.` });
      findings.push(makeFinding(i, "DUPLICATE_EVENT_ID", `Doublon rejeté (idempotence) : '${eventId}'.`, "warn"));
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
  const verdict =
    rejections.length === 0
      ? {
          level: "ok",
          title: "VERDICT : 100% DES ÉVÉNEMENTS VALIDÉS & IDEMPOTENTS",
          desc: `${accepted.length}/${events.length} webhooks acceptés sans doublon ni charge invalide.`
        }
      : {
          level: criticalCount > 0 ? "critical" : "warn",
          title: `VERDICT : ${rejections.length} ÉVÉNEMENT(S) BLOQUÉ(S) PAR LE GARDE-FOU (${rate}% ACCEPTÉS)`,
          desc: `${accepted.length} événement(s) transmis · ${rejections.length} rejet(s) / doublon(s) neutralisé(s) avant traitement.`
        };

  return {
    metricsText: `WEBHOOK · Acceptés: ${accepted.length}/${events.length} · Rejetés: ${rejections.length} · Taux: ${rate}%`,
    verdict,
    kpis: [
      { label: "Événements reçus", value: String(events.length) },
      { label: "Acceptés (idempotents)", value: String(accepted.length) },
      { label: "Rejetés / doublons", value: String(rejections.length) },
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

function renderVerdict(bannerEl, titleEl, descEl, verdict) {
  if (!bannerEl || !titleEl || !descEl || !verdict) return;
  bannerEl.classList.remove("is-warn", "is-critical");
  if (verdict.level === "critical") {
    bannerEl.classList.add("is-critical");
  } else if (verdict.level === "warn") {
    bannerEl.classList.add("is-warn");
  }
  titleEl.textContent = verdict.title;
  descEl.textContent = verdict.desc;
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
    okItem.textContent = "Aucune anomalie ni rejet détecté — flux conforme aux règles de contrôle.";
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
    more.textContent = `... ${findings.length - MAX_DISPLAY_ROWS} éléments supplémentaires masqués (voir JSON).`;
    nodes.push(more);
  }

  container.replaceChildren(...nodes);
}

function buildAnomalySample(mode) {
  if (mode === "sku") {
    return [
      ...SAMPLES.sku,
      { sku: "SKU-001", name: "Doublon normalisé injecté", quantity: 8, unit_price: 45.5, warehouse: "WH-NORTH" },
      { sku: "sku-neg", name: "Quantité négative injectée", quantity: -12, unit_price: 25.0, warehouse: "WH-SOUTH" },
      { sku: "sku-err-price", name: "Prix corrompu injecté", quantity: 10, unit_price: "CORRUPTED", warehouse: "WH-CENTRAL" },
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

document.addEventListener("DOMContentLoaded", () => {
  const modeSelect = document.getElementById("demo-mode");
  const runBtn = document.getElementById("run-demo-btn");
  const injectBtn = document.getElementById("inject-anomaly-btn");
  const resetBtn = document.getElementById("reset-sample-btn");
  const toggleJsonBtn = document.getElementById("toggle-json-btn");
  const jsonSectionEl = document.getElementById("json-section");
  const verdictBannerEl = document.getElementById("demo-verdict");
  const verdictTitleEl = document.getElementById("demo-verdict-title");
  const verdictDescEl = document.getElementById("demo-verdict-desc");
  const metricsEl = document.getElementById("demo-metrics");
  const runMetaEl = document.getElementById("demo-run-meta");
  const kpiGridEl = document.getElementById("demo-kpi-grid");
  const anomaliesEl = document.getElementById("demo-anomalies");
  const inputEl = document.getElementById("demo-input");
  const outputEl = document.getElementById("demo-output");

  if (!modeSelect || !runBtn || !resetBtn || !metricsEl || !inputEl || !outputEl) {
    return;
  }

  let runCount = 0;

  function updateRunMeta(actionLabel, ok) {
    runCount += 1;
    const ts = formatClockNow();
    if (runMetaEl) {
      runMetaEl.textContent = `Exécutions : ${runCount} · Action : ${actionLabel} · Dernier passage : ${ts}`;
      runMetaEl.style.color = ok ? "#93c5fd" : "#fca5a5";
    }
  }

  function loadSample(mode) {
    const sample = SAMPLES[mode] ?? SAMPLES.sku;
    inputEl.value = JSON.stringify(sample, null, 2);
  }

  function executeCurrent(actionLabel) {
    const mode = modeSelect.value;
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
      renderVerdict(verdictBannerEl, verdictTitleEl, verdictDescEl, outcome.verdict);
      metricsEl.textContent = outcome.metricsText;
      renderKpis(kpiGridEl, outcome.kpis);
      renderFindings(anomaliesEl, outcome.findings);
      outputEl.textContent = JSON.stringify(outcome.report, null, 2);
      updateRunMeta(actionLabel || "EXÉCUTER", true);
    } catch (err) {
      const msg = err && err.message ? err.message : "Erreur d'exécution JSON.";
      renderVerdict(verdictBannerEl, verdictTitleEl, verdictDescEl, {
        level: "critical",
        title: "VERDICT : ÉCHEC D'ANALYSE — JSON INVALIDE",
        desc: msg
      });
      metricsEl.textContent = `Erreur : ${msg}`;
      renderKpis(kpiGridEl, []);
      renderFindings(anomaliesEl, [makeFinding(0, "INPUT_ERROR", msg, "critical")]);
      outputEl.textContent = JSON.stringify({ error: msg }, null, 2);
      updateRunMeta(actionLabel || "EXÉCUTER", false);
    }
  }

  if (toggleJsonBtn && jsonSectionEl) {
    toggleJsonBtn.addEventListener("click", () => {
      jsonSectionEl.classList.toggle("is-collapsed");
    });
  }

  modeSelect.addEventListener("change", () => {
    loadSample(modeSelect.value);
    executeCurrent("CHANGEMENT MOTEUR");
  });

  runBtn.addEventListener("click", () => {
    executeCurrent("EXÉCUTER");
  });

  if (injectBtn) {
    injectBtn.addEventListener("click", () => {
      inputEl.value = JSON.stringify(buildAnomalySample(modeSelect.value), null, 2);
      executeCurrent("INJECTION CAS TEST");
    });
  }

  resetBtn.addEventListener("click", () => {
    loadSample(modeSelect.value);
    executeCurrent("RÉINITIALISATION");
  });

  loadSample(modeSelect.value);
  executeCurrent("INITIALISATION");
});
