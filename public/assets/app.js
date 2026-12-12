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
      sku: "SKU_001",
      name: "Capteur optique industriel V2 (doublon casse/separateur)",
      quantity: 10,
      unit_price: 45.5,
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
      sku: "sku-err-qty",
      name: "Lot anomalie quantite negative",
      quantity: -4,
      unit_price: 12.0,
      warehouse: "WH-NORTH"
    },
    {
      sku: "sku-err-price",
      name: "Lot anomalie prix invalide",
      quantity: 15,
      unit_price: "BAD_PRICE",
      warehouse: "WH-CENTRAL"
    },
    {
      sku: "   ",
      name: "Ligne sans SKU",
      quantity: 5,
      unit_price: 9.5,
      warehouse: "WH-SOUTH"
    },
    {
      sku: "pack-cable-018",
      name: "",
      quantity: 12,
      unit_price: 6.0,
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
        actual_hours: 29.0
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
        quantity: -10,
        target_sla_hours: 12,
        actual_hours: 11.0
      },
      {
        movement_id: "MOV-105",
        sku: "NET-GW-009",
        movement_type: "OUTBOUND",
        quantity: 999,
        target_sla_hours: 12,
        actual_hours: 5.0
      },
      {
        movement_id: "MOV-106",
        sku: "SKU-001",
        movement_type: "INVALID_TYPE",
        quantity: 5,
        target_sla_hours: 12,
        actual_hours: 3.0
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
      event_id: "evt-9001",
      event_type: "ORDER.CREATED",
      timestamp: "2026-12-11T10:19:00Z",
      data: { order_ref: "CMD-4410", sku: "SKU-001", qty: 12 }
    },
    {
      event_id: "",
      event_type: "ORDER.CREATED",
      timestamp: "2026-12-11T10:20:00Z",
      data: { order_ref: "CMD-4411" }
    },
    {
      event_id: "evt-9003",
      event_type: "ORDER.CREATED",
      timestamp: "2026-12-11T10:21:00Z",
      data: "NOT_AN_OBJECT"
    },
    {
      event_id: "evt-9004",
      event_type: "",
      timestamp: "2026-12-11T10:22:00Z",
      data: { order_ref: "CMD-4412" }
    }
  ]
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

function makeFinding(index, code, message, severity) {
  return {
    severity: severity === "critical" ? "critical" : "warn",
    text: `[#${index}] [${severity === "critical" ? "CRITIQUE" : "ALERTE"}] ${code} — ${message}`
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

  for (let i = 0; i < records.length; i += 1) {
    const row = records[i];
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      anomalies.push({ index: i, code: "INVALID_RECORD", message: "Entrée non objet." });
      findings.push(makeFinding(i, "INVALID_RECORD", "Entrée non objet.", "critical"));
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
      continue;
    }
    if (priceNum === null) {
      anomalies.push({ index: i, raw_sku: rawSku, code: "INVALID_UNIT_PRICE", message: `Prix unitaire invalide pour '${sku}'.` });
      findings.push(makeFinding(i, "INVALID_UNIT_PRICE", `Prix unitaire invalide pour '${sku}'.`, "critical"));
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

  const report = {
    valid_items: validItems,
    anomalies,
    summary: {
      input_records: records.length,
      valid_records: validItems.length,
      anomaly_records: anomalies.length,
      total_units: totalUnits,
      total_inventory_value: totalValue
    }
  };

  return {
    metricsText: `SKU · Valides: ${validItems.length}/${records.length} · Anomalies: ${anomalies.length} · Valeur: ${totalValue.toFixed(2)}`,
    kpis: [
      { label: "Lignes analysées", value: String(records.length) },
      { label: "Articles valides", value: String(validItems.length) },
      { label: "Anomalies bloquées", value: String(anomalies.length) },
      { label: "Valeur stock validée", value: totalValue.toFixed(2) }
    ],
    findings,
    report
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

  for (let i = 0; i < movements.length; i += 1) {
    const mov = movements[i];
    if (!mov || typeof mov !== "object") {
      anomalies.push({ index: i, code: "INVALID_MOVEMENT", message: "Mouvement non objet." });
      findings.push(makeFinding(i, "INVALID_MOVEMENT", "Mouvement non objet.", "critical"));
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

  const report = {
    movements: reconciled,
    final_stock_by_sku: finalStockObj,
    anomalies,
    summary: {
      input_movements: movements.length,
      reconciled_movements: reconciled.length,
      anomaly_count: anomalies.length,
      sla_checked: slaChecked,
      sla_met: slaMet,
      sla_breached: slaBreached,
      sla_compliance_pct: slaPct
    }
  };

  return {
    metricsText: `SLA · Réconciliés: ${reconciled.length}/${movements.length} · Conformité SLA: ${slaPct}% · Écarts: ${anomalies.length}`,
    kpis: [
      { label: "Mouvements reçus", value: String(movements.length) },
      { label: "Réconciliés", value: String(reconciled.length) },
      { label: "Conformité SLA", value: `${slaPct}%` },
      { label: "Écarts & alertes", value: String(anomalies.length) }
    ],
    findings,
    report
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

  for (let i = 0; i < events.length; i += 1) {
    const evt = events[i];
    if (!evt || typeof evt !== "object" || Array.isArray(evt)) {
      rejections.push({ index: i, code: "MALFORMED_EVENT", message: "Événement non objet." });
      findings.push(makeFinding(i, "MALFORMED_EVENT", "Événement non objet.", "critical"));
      continue;
    }

    const eventId = typeof evt.event_id === "string" ? evt.event_id.trim() : "";
    const eventType = typeof evt.event_type === "string" ? evt.event_type.trim() : "";
    const timestamp = typeof evt.timestamp === "string" ? evt.timestamp.trim() : "";
    const dataObj = evt.data;

    if (!eventId || eventId.length > 128) {
      rejections.push({ index: i, code: "MISSING_OR_OVERSIZED_EVENT_ID", message: "event_id absent ou trop long." });
      findings.push(makeFinding(i, "MISSING_OR_OVERSIZED_EVENT_ID", "event_id absent ou trop long.", "critical"));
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

  const report = {
    accepted_events: accepted,
    rejections,
    summary: {
      input_events: events.length,
      accepted_events: accepted.length,
      rejected_events: rejections.length
    }
  };

  return {
    metricsText: `WEBHOOK · Acceptés: ${accepted.length}/${events.length} · Rejetés: ${rejections.length}`,
    kpis: [
      { label: "Événements reçus", value: String(events.length) },
      { label: "Acceptés (idempotents)", value: String(accepted.length) },
      { label: "Rejetés", value: String(rejections.length) },
      { label: "Taux d'acceptation", value: events.length > 0 ? `${Math.round((accepted.length / events.length) * 100)}%` : "0%" }
    ],
    findings,
    report
  };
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
    okItem.textContent = "Aucune anomalie ni rejet détecté sur ce jeu d'entrée.";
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
      { sku: "sku-001", name: "Doublon injecté", quantity: 3, unit_price: 45.5, warehouse: "WH-NORTH" },
      { sku: "sku-neg", name: "Stock négatif injecté", quantity: -10, unit_price: 15.0, warehouse: "WH-SOUTH" }
    ];
  }
  if (mode === "sla") {
    return {
      opening_stock: { ...SAMPLES.sla.opening_stock },
      movements: [
        ...SAMPLES.sla.movements,
        { movement_id: "MOV-999", sku: "SKU-001", movement_type: "OUTBOUND", quantity: 9999, target_sla_hours: 4, actual_hours: 12 }
      ]
    };
  }
  return [
    ...SAMPLES.webhook,
    { event_id: "evt-9001", event_type: "ORDER.CREATED", timestamp: "2026-12-11T10:30:00Z", data: { replay: true } }
  ];
}

document.addEventListener("DOMContentLoaded", () => {
  const modeSelect = document.getElementById("demo-mode");
  const runBtn = document.getElementById("run-demo-btn");
  const injectBtn = document.getElementById("inject-anomaly-btn");
  const resetBtn = document.getElementById("reset-sample-btn");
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
      metricsEl.textContent = outcome.metricsText;
      renderKpis(kpiGridEl, outcome.kpis);
      renderFindings(anomaliesEl, outcome.findings);
      outputEl.textContent = JSON.stringify(outcome.report, null, 2);
      updateRunMeta(actionLabel || "EXÉCUTER", true);
    } catch (err) {
      const msg = err && err.message ? err.message : "Erreur d'exécution JSON.";
      metricsEl.textContent = `Erreur : ${msg}`;
      renderKpis(kpiGridEl, []);
      renderFindings(anomaliesEl, [makeFinding(0, "INPUT_ERROR", msg, "critical")]);
      outputEl.textContent = JSON.stringify({ error: msg }, null, 2);
      updateRunMeta(actionLabel || "EXÉCUTER", false);
    }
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
