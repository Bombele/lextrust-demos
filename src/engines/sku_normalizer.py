from __future__ import annotations

from dataclasses import asdict, dataclass, field
import re
from typing import Any

MAX_RECORDS: int = 10000
_SEPARATOR_RE = re.compile(r"[\s/_.-]+")


@dataclass(frozen=True)
class AnomalyRecord:
    index: int
    raw_sku: str
    code: str
    message: str


@dataclass(frozen=True)
class NormalizedSkuItem:
    sku: str
    raw_sku: str
    name: str
    quantity: int
    unit_price: float
    line_total: float
    warehouse: str


@dataclass(frozen=True)
class NormalizationResult:
    valid_items: list[NormalizedSkuItem] = field(default_factory=list)
    anomalies: list[AnomalyRecord] = field(default_factory=list)
    summary: dict[str, int | float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "valid_items": [asdict(item) for item in self.valid_items],
            "anomalies": [asdict(anom) for anom in self.anomalies],
            "summary": dict(self.summary),
        }


def canonicalize_sku(raw_value: Any) -> str:
    if not isinstance(raw_value, str):
        return ""
    cleaned = raw_value.strip().upper()
    if not cleaned:
        return ""
    collapsed = _SEPARATOR_RE.sub("-", cleaned).strip("-")
    return collapsed


def _parse_int_strict(value: Any) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if value.is_integer():
            return int(value)
        return None
    if isinstance(value, str):
        text = value.strip().replace(",", ".")
        if not text:
            return None
        try:
            num = float(text)
        except ValueError:
            return None
        if num.is_integer():
            return int(num)
    return None


def _parse_float_strict(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        val = float(value)
        return val if val == val and abs(val) != float("inf") else None
    if isinstance(value, str):
        text = value.strip().replace(" ", "").replace(",", ".")
        if not text:
            return None
        try:
            val = float(text)
        except ValueError:
            return None
        return val if val == val and abs(val) != float("inf") else None
    return None


def normalize_sku_records(raw_records: list[dict[str, Any]]) -> NormalizationResult:
    if not isinstance(raw_records, list):
        raise ValueError("raw_records must be a list of dictionaries.")

    total_input = len(raw_records)
    if total_input > MAX_RECORDS:
        raise ValueError(
            f"Input size ({total_input}) exceeds MAX_RECORDS limit ({MAX_RECORDS})."
        )

    valid_items: list[NormalizedSkuItem] = []
    anomalies: list[AnomalyRecord] = []
    seen_skus: set[str] = set()

    for idx in range(total_input):
        row = raw_records[idx]
        if not isinstance(row, dict):
            anomalies.append(
                AnomalyRecord(
                    index=idx,
                    raw_sku="",
                    code="INVALID_ROW_TYPE",
                    message="Row is not a JSON/dictionary object.",
                )
            )
            continue

        raw_sku_val = row.get("sku", "")
        raw_sku_str = str(raw_sku_val) if raw_sku_val is not None else ""
        sku = canonicalize_sku(raw_sku_val)
        if not sku:
            anomalies.append(
                AnomalyRecord(
                    index=idx,
                    raw_sku=raw_sku_str,
                    code="MISSING_SKU",
                    message="SKU is missing or empty after normalization.",
                )
            )
            continue

        if sku in seen_skus:
            anomalies.append(
                AnomalyRecord(
                    index=idx,
                    raw_sku=raw_sku_str,
                    code="DUPLICATE_SKU",
                    message=f"Duplicate normalized SKU '{sku}' detected.",
                )
            )
            continue

        raw_name = row.get("name", "")
        name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else ""
        if not name:
            anomalies.append(
                AnomalyRecord(
                    index=idx,
                    raw_sku=raw_sku_str,
                    code="MISSING_NAME",
                    message=f"Item name missing for SKU '{sku}'.",
                )
            )
            continue

        qty = _parse_int_strict(row.get("quantity"))
        if qty is None or qty <= 0:
            anomalies.append(
                AnomalyRecord(
                    index=idx,
                    raw_sku=raw_sku_str,
                    code="INVALID_QUANTITY",
                    message=f"Invalid or non-positive quantity for SKU '{sku}'.",
                )
            )
            continue

        price = _parse_float_strict(row.get("unit_price"))
        if price is None or price < 0.0:
            anomalies.append(
                AnomalyRecord(
                    index=idx,
                    raw_sku=raw_sku_str,
                    code="INVALID_UNIT_PRICE",
                    message=f"Invalid or negative unit_price for SKU '{sku}'.",
                )
            )
            continue

        raw_wh = row.get("warehouse", "DEFAULT")
        warehouse = (
            raw_wh.strip().upper()
            if isinstance(raw_wh, str) and raw_wh.strip()
            else "DEFAULT"
        )

        seen_skus.add(sku)
        line_total = round(qty * price, 4)
        valid_items.append(
            NormalizedSkuItem(
                sku=sku,
                raw_sku=raw_sku_str,
                name=name,
                quantity=qty,
                unit_price=round(price, 4),
                line_total=line_total,
                warehouse=warehouse,
            )
        )

    total_units = sum(item.quantity for item in valid_items)
    total_value = round(sum(item.line_total for item in valid_items), 4)

    summary: dict[str, int | float] = {
        "input_records": total_input,
        "valid_records": len(valid_items),
        "anomaly_records": len(anomalies),
        "total_units": total_units,
        "total_inventory_value": total_value,
    }

    return NormalizationResult(
        valid_items=valid_items,
        anomalies=anomalies,
        summary=summary,
    )
