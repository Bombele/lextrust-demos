from __future__ import annotations

import json
from pathlib import Path
import sys
import unittest

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.engines.payload_gatekeeper import MAX_EVENTS, validate_webhook_batch
from src.engines.sku_normalizer import MAX_RECORDS, normalize_sku_records
from src.engines.stock_sla_reconciler import MAX_MOVEMENTS, reconcile_stock_and_sla


class TestLexTrustEngines(unittest.TestCase):
    def test_sku_normalizer_nominal_and_anomalies(self) -> None:
        records = [
            {
                "sku": " sku-001 ",
                "name": "Capteur optique",
                "quantity": 10,
                "unit_price": "25.00",
                "warehouse": "wh-north",
            },
            {
                "sku": "SKU_001",
                "name": "Doublon SKU",
                "quantity": 5,
                "unit_price": 25.0,
                "warehouse": "WH-NORTH",
            },
            {
                "sku": "sku-bad-qty",
                "name": "Quantite negative",
                "quantity": -2,
                "unit_price": 10.0,
                "warehouse": "WH-NORTH",
            },
            {
                "sku": "sku-bad-price",
                "name": "Prix invalide",
                "quantity": 4,
                "unit_price": "INVALID",
                "warehouse": "WH-NORTH",
            },
        ]

        report = normalize_sku_records(records).to_dict()
        self.assertEqual(report["summary"]["valid_records"], 1)
        self.assertEqual(report["summary"]["anomaly_records"], 3)
        self.assertEqual(report["valid_items"][0]["sku"], "SKU-001")
        anomaly_codes = {item["code"] for item in report["anomalies"]}
        self.assertIn("DUPLICATE_SKU", anomaly_codes)
        self.assertIn("INVALID_QUANTITY", anomaly_codes)
        self.assertIn("INVALID_UNIT_PRICE", anomaly_codes)

    def test_sku_normalizer_max_records_guard(self) -> None:
        oversized = [
            {"sku": f"SKU-{idx}", "name": "Item", "quantity": 1, "unit_price": 1.0}
            for idx in range(MAX_RECORDS + 1)
        ]
        with self.assertRaises(ValueError):
            normalize_sku_records(oversized)

    def test_stock_sla_reconciler_nominal_and_anomalies(self) -> None:
        opening_stock = {"SKU-001": 50}
        movements = [
            {
                "movement_id": "M-1",
                "sku": "sku-001",
                "movement_type": "INBOUND",
                "quantity": 20,
                "target_sla_hours": 10,
                "actual_hours": 7.5,
            },
            {
                "movement_id": "M-2",
                "sku": "SKU-001",
                "movement_type": "OUTBOUND",
                "quantity": 30,
                "target_sla_hours": 8,
                "actual_hours": 9.5,
            },
            {
                "movement_id": "M-3",
                "sku": "SKU-001",
                "movement_type": "OUTBOUND",
                "quantity": 500,
                "target_sla_hours": 8,
                "actual_hours": 2.0,
            },
        ]

        report = reconcile_stock_and_sla(opening_stock, movements).to_dict()
        self.assertEqual(report["final_stock_by_sku"]["SKU-001"], 40)
        self.assertEqual(report["summary"]["reconciled_movements"], 2)
        self.assertEqual(report["summary"]["anomaly_count"], 1)
        self.assertEqual(report["summary"]["sla_breached"], 1)
        self.assertEqual(report["anomalies"][0]["code"], "NEGATIVE_STOCK_PROJECTION")

    def test_stock_sla_reconciler_max_movements_guard(self) -> None:
        oversized = [
            {
                "movement_id": f"M-{idx}",
                "sku": "SKU-001",
                "movement_type": "INBOUND",
                "quantity": 1,
                "target_sla_hours": 10,
                "actual_hours": 1,
            }
            for idx in range(MAX_MOVEMENTS + 1)
        ]
        with self.assertRaises(ValueError):
            reconcile_stock_and_sla({"SKU-001": 0}, oversized)

    def test_payload_gatekeeper_idempotency_and_anomalies(self) -> None:
        events = [
            {
                "event_id": "evt-1",
                "event_type": "order.created",
                "timestamp": "2026-12-11T12:00:00Z",
                "data": {"order_id": "ORD-1"},
            },
            {
                "event_id": "evt-1",
                "event_type": "order.created",
                "timestamp": "2026-12-11T12:05:00Z",
                "data": {"order_id": "ORD-1"},
            },
            {
                "event_id": "evt-2",
                "event_type": "order.created",
                "timestamp": "2026-12-11T12:10:00Z",
                "data": {"order_id": "ORD-2"},
            },
        ]

        report = validate_webhook_batch(events).to_dict()
        self.assertEqual(report["summary"]["accepted_events"], 2)
        self.assertEqual(report["summary"]["rejected_events"], 1)
        rejection_codes = {item["code"] for item in report["rejections"]}
        self.assertIn("DUPLICATE_EVENT_ID", rejection_codes)

    def test_payload_gatekeeper_max_events_guard(self) -> None:
        oversized = [
            {
                "event_id": f"evt-{idx}",
                "event_type": "ping",
                "timestamp": "2026-12-11T12:00:00Z",
                "data": {"ok": True},
            }
            for idx in range(MAX_EVENTS + 1)
        ]
        with self.assertRaises(ValueError):
            validate_webhook_batch(oversized)

    def test_sample_datasets_end_to_end(self) -> None:
        sku_records = json.loads(
            (REPO_ROOT / "data" / "sample_sku_inventory.json").read_text(encoding="utf-8")
        )
        sku_report = normalize_sku_records(sku_records).to_dict()
        self.assertEqual(sku_report["summary"]["input_records"], 8)
        self.assertEqual(sku_report["summary"]["valid_records"], 3)

        sla_payload = json.loads(
            (REPO_ROOT / "data" / "sample_3pl_movements.json").read_text(encoding="utf-8")
        )
        sla_report = reconcile_stock_and_sla(
            sla_payload["opening_stock"], sla_payload["movements"]
        ).to_dict()
        self.assertEqual(sla_report["summary"]["input_movements"], 6)
        self.assertEqual(sla_report["summary"]["reconciled_movements"], 4)

        webhook_events = json.loads(
            (REPO_ROOT / "data" / "sample_webhook_events.json").read_text(encoding="utf-8")
        )
        wh_report = validate_webhook_batch(webhook_events).to_dict()
        self.assertEqual(wh_report["summary"]["input_events"], 6)
        self.assertEqual(wh_report["summary"]["accepted_events"], 2)


if __name__ == "__main__":
    unittest.main()
