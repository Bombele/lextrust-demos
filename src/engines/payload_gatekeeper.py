from __future__ import annotations

from dataclasses import asdict, dataclass, field
import re
from typing import Any

MAX_EVENTS: int = 10000
MAX_EVENT_ID_LEN: int = 128
MAX_TIMESTAMP_LEN: int = 64
_TYPE_CLEAN_RE = re.compile(r"[^A-Z0-9._-]+")
_TYPE_SEP_RE = re.compile(r"[\s/]+")


@dataclass(frozen=True)
class RejectedPayload:
    index: int
    event_id: str
    event_type: str
    code: str
    message: str


@dataclass(frozen=True)
class AcceptedPayload:
    event_id: str
    event_type: str
    timestamp: str
    payload_keys: list[str]
    data: dict[str, Any]


@dataclass(frozen=True)
class GatekeeperResult:
    accepted_events: list[AcceptedPayload] = field(default_factory=list)
    rejections: list[RejectedPayload] = field(default_factory=list)
    summary: dict[str, int | float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "accepted_events": [asdict(ev) for ev in self.accepted_events],
            "rejections": [asdict(rej) for rej in self.rejections],
            "summary": dict(self.summary),
        }


def _normalize_event_type(raw_type: Any) -> str:
    if not isinstance(raw_type, str):
        return ""
    trimmed = raw_type.strip().upper()
    if not trimmed:
        return ""
    sep_norm = _TYPE_SEP_RE.sub(".", trimmed)
    cleaned = _TYPE_CLEAN_RE.sub("_", sep_norm).strip("._-")
    return cleaned


def validate_webhook_batch(events: list[dict[str, Any]]) -> GatekeeperResult:
    if not isinstance(events, list):
        raise ValueError("events must be a list of webhook/event dictionaries.")

    total_events = len(events)
    if total_events > MAX_EVENTS:
        raise ValueError(
            f"Event count ({total_events}) exceeds MAX_EVENTS limit ({MAX_EVENTS})."
        )

    accepted: list[AcceptedPayload] = []
    rejections: list[RejectedPayload] = []
    seen_event_ids: set[str] = set()

    for idx in range(total_events):
        row = events[idx]
        if not isinstance(row, dict):
            rejections.append(
                RejectedPayload(
                    index=idx,
                    event_id="",
                    event_type="",
                    code="INVALID_PAYLOAD_TYPE",
                    message="Payload item is not a dictionary object.",
                )
            )
            continue

        raw_id = row.get("event_id", "")
        event_id = raw_id.strip() if isinstance(raw_id, str) else ""
        if not event_id or len(event_id) > MAX_EVENT_ID_LEN:
            rejections.append(
                RejectedPayload(
                    index=idx,
                    event_id=event_id[:MAX_EVENT_ID_LEN],
                    event_type="",
                    code="MISSING_OR_OVERSIZED_EVENT_ID",
                    message="event_id is missing or exceeds maximum allowed length.",
                )
            )
            continue

        if event_id in seen_event_ids:
            rejections.append(
                RejectedPayload(
                    index=idx,
                    event_id=event_id,
                    event_type="",
                    code="DUPLICATE_EVENT_ID",
                    message=f"Duplicate event_id '{event_id}' rejected for idempotency.",
                )
            )
            continue

        event_type = _normalize_event_type(row.get("event_type", ""))
        if not event_type:
            rejections.append(
                RejectedPayload(
                    index=idx,
                    event_id=event_id,
                    event_type="",
                    code="MISSING_EVENT_TYPE",
                    message="event_type is missing or empty after normalization.",
                )
            )
            continue

        raw_ts = row.get("timestamp", "")
        timestamp = raw_ts.strip() if isinstance(raw_ts, str) else ""
        if not timestamp or len(timestamp) < 8 or len(timestamp) > MAX_TIMESTAMP_LEN:
            rejections.append(
                RejectedPayload(
                    index=idx,
                    event_id=event_id,
                    event_type=event_type,
                    code="INVALID_TIMESTAMP",
                    message="timestamp must be a valid string between 8 and 64 characters.",
                )
            )
            continue

        data_obj = row.get("data")
        if not isinstance(data_obj, dict) or len(data_obj) == 0:
            rejections.append(
                RejectedPayload(
                    index=idx,
                    event_id=event_id,
                    event_type=event_type,
                    code="INVALID_DATA_OBJECT",
                    message="Field 'data' must be a non-empty dictionary.",
                )
            )
            continue

        seen_event_ids.add(event_id)
        payload_keys = sorted(str(k) for k in data_obj.keys())
        accepted.append(
            AcceptedPayload(
                event_id=event_id,
                event_type=event_type,
                timestamp=timestamp,
                payload_keys=payload_keys,
                data=dict(data_obj),
            )
        )

    acceptance_rate = (
        round((len(accepted) / total_events) * 100.0, 2) if total_events > 0 else 0.0
    )

    summary: dict[str, int | float] = {
        "input_events": total_events,
        "accepted_events": len(accepted),
        "rejected_events": len(rejections),
        "unique_event_ids": len(seen_event_ids),
        "acceptance_rate_pct": acceptance_rate,
    }

    return GatekeeperResult(
        accepted_events=accepted,
        rejections=rejections,
        summary=summary,
    )
