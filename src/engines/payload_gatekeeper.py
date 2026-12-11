from __future__ import annotations

from dataclasses import asdict, dataclass, field
import re
from typing import Any

MAX_EVENTS: int = 10000
_EVENT_TYPE_RE = re.compile(r"[^A-Z0-9._-]+")


@dataclass(frozen=True)
class GatekeeperRejection:
    index: int
    event_id: str
    event_type: str
    code: str
    message: str


@dataclass(frozen=True)
class AcceptedEvent:
    index: int
    event_id: str
    event_type: str
    timestamp: str
    payload_keys: list[str]
    data: dict[str, Any]


@dataclass(frozen=True)
class GatekeeperResult:
    accepted_events: list[AcceptedEvent] = field(default_factory=list)
    rejections: list[GatekeeperRejection] = field(default_factory=list)
    summary: dict[str, int | float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "accepted_events": [asdict(ev) for ev in self.accepted_events],
            "rejections": [asdict(rej) for rej in self.rejections],
            "summary": dict(self.summary),
        }


def _normalize_event_type(raw_value: Any) -> str:
    if not isinstance(raw_value, str):
        return ""
    cleaned = raw_value.strip().upper().replace(" ", "_").replace("/", ".")
    if not cleaned:
        return ""
    return _EVENT_TYPE_RE.sub("_", cleaned).strip("_.")


def _normalize_timestamp(raw_value: Any) -> str:
    if isinstance(raw_value, bool) or raw_value is None:
        return ""
    if isinstance(raw_value, (int, float)):
        val = float(raw_value)
        if val != val or abs(val) == float("inf") or val <= 0:
            return ""
        return str(int(val)) if val.is_integer() else str(round(val, 3))
    if isinstance(raw_value, str):
        text = raw_value.strip()
        if len(text) < 8 or len(text) > 64:
            return ""
        return text
    return ""


def validate_webhook_batch(
    raw_events: list[dict[str, Any]],
    allowed_event_types: set[str] | frozenset[str] | None = None,
) -> GatekeeperResult:
    if not isinstance(raw_events, list):
        raise ValueError("raw_events must be a list of dictionaries.")

    total_events = len(raw_events)
    if total_events > MAX_EVENTS:
        raise ValueError(
            f"Events count ({total_events}) exceeds MAX_EVENTS limit ({MAX_EVENTS})."
        )

    allowed_set: frozenset[str] | None = None
    if allowed_event_types is not None:
        normalized_allowed = {
            _normalize_event_type(item)
            for item in allowed_event_types
            if _normalize_event_type(item)
        }
        allowed_set = frozenset(normalized_allowed)

    accepted: list[AcceptedEvent] = []
    rejections: list[GatekeeperRejection] = []
    seen_event_ids: set[str] = set()

    for idx in range(total_events):
        row = raw_events[idx]
        if not isinstance(row, dict):
            rejections.append(
                GatekeeperRejection(
                    index=idx,
                    event_id="",
                    event_type="",
                    code="INVALID_PAYLOAD_TYPE",
                    message="Event payload is not a JSON/dictionary object.",
                )
            )
            continue

        raw_ev_id = row.get("event_id", "")
        event_id = raw_ev_id.strip() if isinstance(raw_ev_id, str) else ""
        if not event_id:
            rejections.append(
                GatekeeperRejection(
                    index=idx,
                    event_id="",
                    event_type="",
                    code="MISSING_EVENT_ID",
                    message="Missing or empty event_id.",
                )
            )
            continue

        if event_id in seen_event_ids:
            rejections.append(
                GatekeeperRejection(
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
                GatekeeperRejection(
                    index=idx,
                    event_id=event_id,
                    event_type="",
                    code="MISSING_EVENT_TYPE",
                    message=f"Invalid or missing event_type for '{event_id}'.",
                )
            )
            continue

        if allowed_set is not None and event_type not in allowed_set:
            rejections.append(
                GatekeeperRejection(
                    index=idx,
                    event_id=event_id,
                    event_type=event_type,
                    code="DISALLOWED_EVENT_TYPE",
                    message=f"event_type '{event_type}' is not in allowed allowlist.",
                )
            )
            continue

        timestamp = _normalize_timestamp(row.get("timestamp"))
        if not timestamp:
            rejections.append(
                GatekeeperRejection(
                    index=idx,
                    event_id=event_id,
                    event_type=event_type,
                    code="INVALID_TIMESTAMP",
                    message=f"Missing or invalid timestamp for '{event_id}'.",
                )
            )
            continue

        data_obj = row.get("data")
        if not isinstance(data_obj, dict) or len(data_obj) == 0:
            rejections.append(
                GatekeeperRejection(
                    index=idx,
                    event_id=event_id,
                    event_type=event_type,
                    code="INVALID_DATA_OBJECT",
                    message=f"Field 'data' must be a non-empty dictionary for '{event_id}'.",
                )
            )
            continue

        seen_event_ids.add(event_id)
        payload_keys = sorted(str(k) for k in data_obj.keys())
        accepted.append(
            AcceptedEvent(
                index=idx,
                event_id=event_id,
                event_type=event_type,
                timestamp=timestamp,
                payload_keys=payload_keys,
                data=dict(data_obj),
            )
        )

    acceptance_rate_pct = (
        round((len(accepted) / total_events) * 100.0, 2) if total_events > 0 else 0.0
    )

    summary: dict[str, int | float] = {
        "input_events": total_events,
        "accepted_events": len(accepted),
        "rejected_events": len(rejections),
        "acceptance_rate_pct": acceptance_rate_pct,
    }

    return GatekeeperResult(
        accepted_events=accepted,
        rejections=rejections,
        summary=summary,
    )
