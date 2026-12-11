from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from src.engines.sku_normalizer import _parse_float_strict, _parse_int_strict, canonicalize_sku

MAX_MOVEMENTS: int = 10000
VALID_MOVEMENT_TYPES: frozenset[str] = frozenset({"INBOUND", "OUTBOUND", "ADJUSTMENT", "DAMAGED"})


@dataclass(frozen=True)
class ReconciliationAnomaly:
    index: int
    movement_id: str
    sku: str
    code: str
    message: str


@dataclass(frozen=True)
class ReconciledMovement:
    movement_id: str
    sku: str
    movement_type: str
    delta_qty: int
    projected_stock: int
    target_sla_hours: float
    actual_hours: float
    sla_status: str


@dataclass(frozen=True)
class ReconciliationResult:
    movements: list[ReconciledMovement] = field(default_factory=list)
    final_stock_by_sku: dict[str, int] = field(default_factory=dict)
    anomalies: list[ReconciliationAnomaly] = field(default_factory=list)
    summary: dict[str, int | float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "movements": [asdict(m) for m in self.movements],
            "final_stock_by_sku": dict(self.final_stock_by_sku),
            "anomalies": [asdict(a) for a in self.anomalies],
            "summary": dict(self.summary),
        }


def reconcile_stock_and_sla(
    opening_stock: dict[str, Any],
    movements: list[dict[str, Any]],
) -> ReconciliationResult:
    if not isinstance(opening_stock, dict):
        raise ValueError("opening_stock must be a dictionary mapping SKU to quantity.")
    if not isinstance(movements, list):
        raise ValueError("movements must be a list of dictionaries.")

    total_movements = len(movements)
    if total_movements > MAX_MOVEMENTS:
        raise ValueError(
            f"Movements count ({total_movements}) exceeds MAX_MOVEMENTS limit ({MAX_MOVEMENTS})."
        )

    stock_map: dict[str, int] = {}
    anomalies: list[ReconciliationAnomaly] = []

    for raw_sku_key, raw_qty_val in opening_stock.items():
        norm_sku = canonicalize_sku(raw_sku_key)
        qty_val = _parse_int_strict(raw_qty_val)
        if not norm_sku or qty_val is None or qty_val < 0:
            anomalies.append(
                ReconciliationAnomaly(
                    index=-1,
                    movement_id="OPENING_STOCK",
                    sku=norm_sku or str(raw_sku_key),
                    code="INVALID_OPENING_STOCK",
                    message="Opening stock SKU or non-negative integer quantity is invalid.",
                )
            )
            continue
        stock_map[norm_sku] = stock_map.get(norm_sku, 0) + qty_val

    reconciled: list[ReconciledMovement] = []
    sla_checked = 0
    sla_met = 0
    sla_breached = 0

    for idx in range(total_movements):
        row = movements[idx]
        if not isinstance(row, dict):
            anomalies.append(
                ReconciliationAnomaly(
                    index=idx,
                    movement_id="",
                    sku="",
                    code="INVALID_MOVEMENT_TYPE",
                    message="Movement entry is not a dictionary.",
                )
            )
            continue

        raw_mov_id = row.get("movement_id", "")
        mov_id = raw_mov_id.strip() if isinstance(raw_mov_id, str) and raw_mov_id.strip() else f"MOV-{idx}"

        sku = canonicalize_sku(row.get("sku", ""))
        if not sku:
            anomalies.append(
                ReconciliationAnomaly(
                    index=idx,
                    movement_id=mov_id,
                    sku="",
                    code="MISSING_SKU",
                    message="Movement SKU is missing or invalid.",
                )
            )
            continue

        raw_mtype = row.get("movement_type", "")
        mtype = raw_mtype.strip().upper() if isinstance(raw_mtype, str) else ""
        if mtype not in VALID_MOVEMENT_TYPES:
            anomalies.append(
                ReconciliationAnomaly(
                    index=idx,
                    movement_id=mov_id,
                    sku=sku,
                    code="UNKNOWN_MOVEMENT_TYPE",
                    message=f"Unsupported movement_type '{raw_mtype}'.",
                )
            )
            continue

        abs_qty = _parse_int_strict(row.get("quantity"))
        if abs_qty is None or abs_qty <= 0:
            anomalies.append(
                ReconciliationAnomaly(
                    index=idx,
                    movement_id=mov_id,
                    sku=sku,
                    code="INVALID_QUANTITY",
                    message="Movement quantity must be a positive integer.",
                )
            )
            continue

        target_sla = _parse_float_strict(row.get("target_sla_hours"))
        actual_hrs = _parse_float_strict(row.get("actual_hours"))
        if target_sla is None or target_sla <= 0.0 or actual_hrs is None or actual_hrs < 0.0:
            anomalies.append(
                ReconciliationAnomaly(
                    index=idx,
                    movement_id=mov_id,
                    sku=sku,
                    code="INVALID_SLA_METRICS",
                    message="target_sla_hours (>0) or actual_hours (>=0) is invalid.",
                )
            )
            continue

        current_qty = stock_map.get(sku, 0)
        if mtype == "INBOUND":
            delta = abs_qty
        elif mtype == "ADJUSTMENT":
            delta = abs_qty - current_qty
        else:
            delta = -abs_qty

        next_qty = current_qty + delta
        if next_qty < 0:
            anomalies.append(
                ReconciliationAnomaly(
                    index=idx,
                    movement_id=mov_id,
                    sku=sku,
                    code="NEGATIVE_STOCK_PROJECTION",
                    message=f"Stock would drop below zero ({next_qty}) after movement '{mov_id}'.",
                )
            )
            continue

        stock_map[sku] = next_qty
        sla_checked += 1
        if actual_hrs <= target_sla:
            sla_status = "MET"
            sla_met += 1
        else:
            sla_status = "BREACHED"
            sla_breached += 1

        reconciled.append(
            ReconciledMovement(
                movement_id=mov_id,
                sku=sku,
                movement_type=mtype,
                delta_qty=delta,
                projected_stock=next_qty,
                target_sla_hours=round(target_sla, 2),
                actual_hours=round(actual_hrs, 2),
                sla_status=sla_status,
            )
        )

    sla_compliance_pct = round((sla_met / sla_checked) * 100.0, 2) if sla_checked > 0 else 0.0

    summary: dict[str, int | float] = {
        "input_movements": total_movements,
        "reconciled_movements": len(reconciled),
        "anomaly_count": len(anomalies),
        "sla_checked": sla_checked,
        "sla_met": sla_met,
        "sla_breached": sla_breached,
        "sla_compliance_pct": sla_compliance_pct,
        "total_ending_units": sum(stock_map.values()),
    }

    return ReconciliationResult(
        movements=reconciled,
        final_stock_by_sku=stock_map,
        anomalies=anomalies,
        summary=summary,
    )
