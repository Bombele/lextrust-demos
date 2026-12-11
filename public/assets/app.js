(() => {
  "use strict";

  const MAX_ITEMS = 500;
  const VALID_MOVEMENT_TYPES = new Set(["INBOUND", "OUTBOUND", "ADJUSTMENT", "DAMAGED"]);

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
        quantity: "85",
        unit_price: 19.75,
        warehouse: "wh-central"
      },
      {
        sku: "net-gw-009",
        name: "Passerelle reseau Edge 4G",
        quantity: 30,
        unit_price: 140.0,
        warehouse: "WH-SOUTH"
      },
      {
        sku: "sku-err-qty",
        name: "Module relais quantite negative",
        quantity: -5,
        unit_price: 22.0,
        warehouse: "WH-NORTH"
      },
      {
        sku: "sku-err-price",
        name: "Adaptateur alimentation prix invalide",
        quantity: 15,
        unit_price: "N/A",
        warehouse: "WH-CENTRAL"
      },
      {
        sku: "",
        name: "Ligne sans identifiant SKU",
        quantity: 12,
        unit_price: 10.0,
        warehouse: "WH-NORTH"
      },
      {
        sku: "pack-cable-018",
        name: "",
        quantity: 50,
        unit_price: 6.25,
        warehouse: "WH-SOUTH"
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
          sku: " sku-001 ",
          movement_type: "INBOUND",
          quantity: 40,
          target_sla_hours: 12,
          actual_hours: 8.5
        },
        {
          movement_id: "MOV-102",
          sku: "LOG_PACK_042",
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
          quantity: 150,
          target_sla_hours: 12,
          actual_hours: 11.0
        },
        {
          movement_id: "MOV-105",
          sku: "NET-GW-009",
          movement_type: "OUTBOUND",
          quantity: 999,
          target_sla_hours: 24,
          actual_hours: 10.0
        },
        {
          movement_id: "MOV-106",
          sku: "SKU-001",
          movement_type: "INVALID_TYPE",
          quantity: 5,
          target_sla_hours: 12,
          actual_hours: 5.0
        }
      ]
    },
    webhook: [
      {
        event_id: "evt-9001",
        event_type: "order.created",
        timestamp: "2026-12-11T10:15:00Z",
        data: { order_ref: "CMD-4410", sku: "SKU-001", qty: 12 }
      },
      {
        event_id: "evt-9002",
        event_type: "inventory/stock_updated",
        timestamp: "2026-12-11T10:18:20Z",
        data: { warehouse: "WH-NORTH", sku: "LOG-PACK-042", delta: -5 }
      },
      {
        event_id: "evt-9001",
        event_type: "order.created",
        timestamp: "2026-12-11T10:19:00Z",
        data: { order_ref: "CMD-4410", sku: "SKU-001", qty: 12 }
      },
      {
        event_id: "",
        event_type: "shipment.dispatched",
        timestamp: "2026-12-11T10:22:00Z",
        data: { tracking: "TRK-8821" }
      },
      {
        event_id: "evt-9004",
        event_type: "sla.alert",
        timestamp: "bad-ts",
        data: { order_ref: "CMD-4419", delay_hours: 3.5 }
      },
      {
        event_id: "evt-9005",
        event_type: "order.created",
        timestamp: "2026-12-11T10:25:00Z",
        data: {}
      }
    ]
  };

  function canonicalizeSku(raw) {
    if (typeof raw !== "string") return "";
    const cleaned = raw.trim().toUpperCase();
    if (!cleaned) return "";
    return cleaned.replace(/[\s/_.-]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function parseStrictInt(val) {
    if (typeof val === "boolean" || val === null || val === undefined) return null;
    if (typeof val === "number") {
      return Number.isFinite(val) && Number.isInteger(val) ? val : null;
    }
    if (typeof val === "string") {
      const s = val.trim().replace(",", ".");
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) && Number.isInteger(n) ? n : null;
    }
    return null;
  }

  function parseStrictFloat(val) {
    if (typeof val === "boolean" || val === null || val === undefined) return null;
    if (typeof val === "number") {
      return Number.isFinite(val) ? val : null;
    }
    if (typeof val === "string") {
      const s = val.trim().replace(/\s+/g, "").replace(",", ".");
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function runSkuDemo(records) {
    if (!Array.isArray(records)) {
      throw new Error("L'entrée SKU doit être un tableau JSON.");
    }
    const limit = Math.min(records.length, MAX_ITEMS);
    const validItems = [];
    const anomalies = [];
    const seen = new Set();

    for (let i = 0; i < limit; i += 1) {
      const row = records[i];
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        anomalies.push({ index: i, code: "INVALID_ROW_TYPE", message: "Ligne non objet." });
        continue;
      }
      const rawSku = row.sku !== undefined && row.sku !== null ? String(row.sku) : "";
      const sku = canonicalizeSku(row.sku);
      if (!sku) {
        anomalies.push({ index: i, raw_sku: rawSku, code: "MISSING_SKU", message: "SKU absent ou vide." });
        continue;
      }
      if (seen.has(sku)) {
        anomalies.push({ index: i, raw_sku: rawSku, code: "DUPLICATE_SKU", message: `Doublon SKU '${sku}'.` });
        continue;
      }
      const name = typeof row.name === "string" ? row.name.trim() : "";
      if (!name) {
        anomalies.push({ index: i, raw_sku: rawSku, code: "MISSING_NAME", message: `Nom manquant pour '${sku}'.` });
        continue;
      }
      const qty = parseStrictInt(row.quantity);
      if (qty === null || qty <= 0) {
        anomalies.push({ index: i, raw_sku: rawSku, code: "INVALID_QUANTITY", message: `Quantité invalide pour '${sku}'.` });
        continue;
      }
      const price = parseStrictFloat(row.unit_price);
      if (price === null || price < 0) {
        anomalies.push({ index: i, raw_sku: rawSku, code: "INVALID_UNIT_PRICE", message: `Prix unitaire invalide pour '${sku}'.` });
        continue;
      }
      const warehouse =
        typeof row.warehouse === "string" && row.warehouse.trim()
          ? row.warehouse.trim().toUpperCase()
          : "DEFAULT";

      seen.add(sku);
      validItems.push({
        sku,
        name,
        quantity: qty,
        unit_price: Number(price.toFixed(4)),
        line_total: Number((qty * price).toFixed(4)),
        warehouse
      });
    }

    return {
      summary: {
        input_records: records.length,
        valid_records: validItems.length,
        anomaly_records: anomalies.length,
        total_units: validItems.reduce((acc, item) => acc + item.quantity, 0)
      },
      valid_items: validItems,
      anomalies
    };
  }

  function runSlaDemo(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("L'entrée SLA doit être un objet JSON.");
    }
    const opening = payload.opening_stock && typeof payload.opening_stock === "object" ? payload.opening_stock : {};
    const movements = Array.isArray(payload.movements) ? payload.movements : [];
    const limit = Math.min(movements.length, MAX_ITEMS);

    const stockMap = {};
    for (const [k, v] of Object.entries(opening)) {
      const sku = canonicalizeSku(k);
      const qty = parseStrictInt(v);
      if (sku && qty !== null && qty >= 0) {
        stockMap[sku] = (stockMap[sku] || 0) + qty;
      }
    }

    const reconciled = [];
    const anomalies = [];
    let slaChecked = 0;
    let slaMet = 0;
    let slaBreached = 0;

    for (let i = 0; i < limit; i += 1) {
      const row = movements[i];
      if (!row || typeof row !== "object") {
        anomalies.push({ index: i, code: "INVALID_MOVEMENT_TYPE", message: "Mouvement invalide." });
        continue;
      }
      const movId = typeof row.movement_id === "string" && row.movement_id.trim() ? row.movement_id.trim() : `MOV-${i}`;
      const sku = canonicalizeSku(row.sku);
      const mtype = typeof row.movement_type === "string" ? row.movement_type.trim().toUpperCase() : "";
      const absQty = parseStrictInt(row.quantity);
      const targetSla = parseStrictFloat(row.target_sla_hours);
      const actualHrs = parseStrictFloat(row.actual_hours);

      if (!sku) {
        anomalies.push({ index: i, movement_id: movId, code: "MISSING_SKU", message: "SKU absent." });
        continue;
      }
      if (!VALID_MOVEMENT_TYPES.has(mtype)) {
        anomalies.push({ index: i, movement_id: movId, sku, code: "UNKNOWN_MOVEMENT_TYPE", message: `Type '${mtype}' inconnu.` });
        continue;
      }
      if (absQty === null || absQty <= 0) {
        anomalies.push({ index: i, movement_id: movId, sku, code: "INVALID_QUANTITY", message: "Quantité invalide." });
        continue;
      }
      if (targetSla === null || targetSla <= 0 || actualHrs === null || actualHrs < 0) {
        anomalies.push({ index: i, movement_id: movId, sku, code: "INVALID_SLA_METRICS", message: "Métriques SLA invalides." });
        continue;
      }

      const currentQty = stockMap[sku] || 0;
      let delta = -absQty;
      if (mtype === "INBOUND") delta = absQty;
      else if (mtype === "ADJUSTMENT") delta = absQty - currentQty;

      const nextQty = currentQty + delta;
      if (nextQty < 0) {
        anomalies.push({
          index: i,
          movement_id: movId,
          sku,
          code: "NEGATIVE_STOCK_PROJECTION",
          message: `Stock négatif projeté (${nextQty}).`
        });
        continue;
      }

      stockMap[sku] = nextQty;
      slaChecked += 1;
      const status = actualHrs <= targetSla ? "MET" : "BREACHED";
      if (status === "MET") slaMet += 1;
      else slaBreached += 1;

      reconciled.push({
        movement_id: movId,
        sku,
        movement_type: mtype,
        delta_qty: delta,
        projected_stock: nextQty,
        sla_status: status
      });
    }

    return {
      summary: {
        input_movements: movements.length,
        reconciled_movements: reconciled.length,
        anomaly_count: anomalies.length,
        sla_compliance_pct: slaChecked > 0 ? Number(((slaMet / slaChecked) * 100).toFixed(2)) : 0,
        sla_breached: slaBreached
      },
      final_stock_by_sku: stockMap,
      movements: reconciled,
      anomalies
    };
  }

  function runWebhookDemo(events) {
    if (!Array.isArray(events)) {
      throw new Error("L'entrée webhook doit être un tableau JSON.");
    }
    const limit = Math.min(events.length, MAX_ITEMS);
    const accepted = [];
    const rejections = [];
    const seenIds = new Set();

    for (let i = 0; i < limit; i += 1) {
      const row = events[i];
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        rejections.push({ index: i, code: "INVALID_PAYLOAD_TYPE", message: "Charge non objet." });
        continue;
      }
      const eventId = typeof row.event_id === "string" ? row.event_id.trim() : "";
      if (!eventId) {
        rejections.push({ index: i, code: "MISSING_EVENT_ID", message: "event_id manquant." });
        continue;
      }
      if (seenIds.has(eventId)) {
        rejections.push({ index: i, event_id: eventId, code: "DUPLICATE_EVENT_ID", message: `Doublon '${eventId}'.` });
        continue;
      }
      const eventType =
        typeof row.event_type === "string"
          ? row.event_type.trim().toUpperCase().replace(/[\s/]+/g, ".").replace(/[^A-Z0-9._-]/g, "_")
          : "";
      if (!eventType) {
        rejections.push({ index: i, event_id: eventId, code: "MISSING_EVENT_TYPE", message: "event_type manquant." });
        continue;
      }
      const ts =
        typeof row.timestamp === "string" && row.timestamp.trim().length >= 8 && row.timestamp.trim().length <= 64
          ? row.timestamp.trim()
          : "";
      if (!ts) {
        rejections.push({ index: i, event_id: eventId, event_type: eventType, code: "INVALID_TIMESTAMP", message: "timestamp invalide." });
        continue;
      }
      const dataObj = row.data && typeof row.data === "object" && !Array.isArray(row.data) ? row.data : null;
      if (!dataObj || Object.keys(dataObj).length === 0) {
        rejections.push({ index: i, event_id: eventId, event_type: eventType, code: "INVALID_DATA_OBJECT", message: "'data' vide ou invalide." });
        continue;
      }

      seenIds.add(eventId);
      accepted.push({
        event_id: eventId,
        event_type: eventType,
        timestamp: ts,
        keys: Object.keys(dataObj)
      });
    }

    return {
      summary: {
        input_events: events.length,
        accepted_events: accepted.length,
        rejected_events: rejections.length,
        acceptance_rate_pct: limit > 0 ? Number(((accepted.length / limit) * 100).toFixed(2)) : 0
      },
      accepted_events: accepted,
      rejections
    };
  }

  function mutateWithSampleAnomaly(mode, parsed) {
    if (mode === "sla" && parsed && typeof parsed === "object" && Array.isArray(parsed.movements)) {
      if (parsed.movements.length < MAX_ITEMS) {
        parsed.movements.push({
          movement_id: `MOV-SLA-BREACH-${parsed.movements.length + 1}`,
          sku: "SKU-001",
          movement_type: "OUTBOUND",
          quantity: 10,
          target_sla_hours: 8,
          actual_hours: 19.5
        });
      }
      return parsed;
    }
    if (mode === "webhook" && Array.isArray(parsed)) {
      if (parsed.length < MAX_ITEMS) {
        parsed.push({
          event_id: "evt-9001",
          event_type: "order.created",
          timestamp: "2026-12-11T10:30:00Z",
          data: { order_ref: "CMD-9999", replay: true }
        });
      }
      return parsed;
    }
    if (Array.isArray(parsed) && parsed.length < MAX_ITEMS) {
      parsed.push({
        sku: "  sku_001 ",
        name: "Doublon injecte pour test",
        quantity: 25,
        unit_price: 45.5,
        warehouse: "WH-NORTH"
      });
    }
    return parsed;
  }

  function init() {
    const modeSelect = document.getElementById("demo-mode");
    const inputArea = document.getElementById("demo-input");
    const runBtn = document.getElementById("run-demo-btn");
    const resetBtn = document.getElementById("reset-sample-btn");
    const metricsBox = document.getElementById("demo-metrics");
    const outputArea = document.getElementById("demo-output");

    if (!modeSelect || !inputArea || !runBtn || !resetBtn || !metricsBox || !outputArea) {
      return;
    }

    let runCounter = 0;

    const loadSample = () => {
      const mode = modeSelect.value;
      const base = SAMPLES[mode] || SAMPLES.sku;
      inputArea.value = JSON.stringify(base, null, 2);
    };

    const executeCurrent = (injectAnomaly = false) => {
      try {
        let parsed = JSON.parse(inputArea.value);
        const mode = modeSelect.value;

        if (injectAnomaly) {
          parsed = mutateWithSampleAnomaly(mode, parsed);
          inputArea.value = JSON.stringify(parsed, null, 2);
        }

        let report;
        if (mode === "sla") report = runSlaDemo(parsed);
        else if (mode === "webhook") report = runWebhookDemo(parsed);
        else report = runSkuDemo(parsed);

        runCounter += 1;
        const nowTime = new Date().toLocaleTimeString([], { hour12: false });
        metricsBox.textContent = `[RUN #${runCounter} @ ${nowTime}] ${JSON.stringify(report.summary)}`;
        outputArea.textContent = JSON.stringify(report, null, 2);
        outputArea.scrollTop = 0;
      } catch (err) {
        runCounter += 1;
        metricsBox.textContent = `[RUN #${runCounter} · ERREUR]`;
        outputArea.textContent = err instanceof Error ? err.message : String(err);
      }
    };

    let anomalyBtn = document.getElementById("inject-anomaly-btn");
    if (!anomalyBtn && runBtn.parentElement) {
      anomalyBtn = document.createElement("button");
      anomalyBtn.type = "button";
      anomalyBtn.id = "inject-anomaly-btn";
      anomalyBtn.className = "btn-secondary";
      anomalyBtn.textContent = "Injecter cas test";
      runBtn.parentElement.insertBefore(anomalyBtn, resetBtn);
      anomalyBtn.addEventListener("click", () => executeCurrent(true));
    }

    modeSelect.addEventListener("change", () => {
      loadSample();
      executeCurrent(false);
    });
    resetBtn.addEventListener("click", () => {
      loadSample();
      executeCurrent(false);
    });
    runBtn.addEventListener("click", () => executeCurrent(false));

    loadSample();
    executeCurrent(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
