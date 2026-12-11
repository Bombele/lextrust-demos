from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.engines.payload_gatekeeper import MAX_EVENTS, validate_webhook_batch

MAX_INPUT_BYTES: int = 1_048_576
DEFAULT_DATA_FILE = REPO_ROOT / "data" / "sample_webhook_events.json"


def load_webhook_events(
    file_path: Path, max_bytes: int = MAX_INPUT_BYTES
) -> list[dict[str, Any]]:
    if not file_path.exists() or not file_path.is_file():
        raise FileNotFoundError(f"Input JSON file not found: {file_path}")

    file_size = file_path.stat().st_size
    if file_size > max_bytes:
        raise ValueError(
            f"Input file size ({file_size} bytes) exceeds limit ({max_bytes} bytes)."
        )

    with file_path.open("r", encoding="utf-8") as handle:
        payload = json.load(handle)

    if not isinstance(payload, list):
        raise ValueError("Expected top-level JSON array of webhook events.")

    if len(payload) > MAX_EVENTS:
        raise ValueError(
            f"Event count ({len(payload)}) exceeds MAX_EVENTS ({MAX_EVENTS})."
        )

    return payload


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="CLI runner for webhook/API payload validation and idempotency."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=DEFAULT_DATA_FILE,
        help="Path to input JSON file (default: data/sample_webhook_events.json).",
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
    events = load_webhook_events(args.input)
    result = validate_webhook_batch(events).to_dict()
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
