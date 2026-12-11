from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.engines.stock_sla_reconciler import MAX_MOVEMENTS, reconcile_stock_and_sla

MAX_INPUT_BYTES: int = 1_048_576
DEFAULT_DATA_FILE = REPO_ROOT / "data" / "sample_3pl_movements.json"


def load_movements_payload(
    file_path: Path, max_bytes: int = MAX_INPUT_BYTES
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if not file_path.exists() or not file_path.is_file():
        raise FileNotFoundError(f"Input JSON file not found: {file_path}")

    file_size = file_path.stat().st_size
    if file_size > max_bytes:
        raise ValueError(
            f"Input file size ({file_size} bytes) exceeds limit ({max_bytes} bytes)."
        )

    with file_path.open("r", encoding="utf-8") as handle:
        payload = json.load(handle)

    if not isinstance(payload, dict):
        raise ValueError("Expected top-level JSON object with 'opening_stock' and 'movements'.")

    opening_stock = payload.get("opening_stock")
    movements = payload.get("movements")

    if not isinstance(opening_stock, dict):
        raise ValueError("Field 'opening_stock' must be a JSON object.")
    if not isinstance(movements, list):
        raise ValueError("Field 'movements' must be a JSON array.")
    if len(movements) > MAX_MOVEMENTS:
        raise ValueError(
            f"Movements count ({len(movements)}) exceeds MAX_MOVEMENTS ({MAX_MOVEMENTS})."
        )

    return opening_stock, movements


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="CLI runner for 3PL stock reconciliation and SLA compliance."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=DEFAULT_DATA_FILE,
        help="Path to input JSON file (default: data/sample_3pl_movements.json).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional output JSON file path. If omitted, prints formatted JSON to stdout.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    opening_stock, movements = load_movements_payload(args.input)
    result = reconcile_stock_and_sla(opening_stock, movements).to_dict()
    serialized = json.dumps(result, indent=2, ensure_ascii=False)

    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("w", encoding="utf-8") as out_handle:
            out_handle.write(serialized + "\n")
    else:
        print(serialized)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
