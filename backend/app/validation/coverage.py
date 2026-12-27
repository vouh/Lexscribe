"""Segment coverage: stretches of the recording that no segment accounts for."""

from collections.abc import Sequence
from typing import Any

MIN_GAP_MS = 10_000  # shorter pauses between turns are normal


def coverage_gaps(segments: Sequence[Any], duration_ms: int = 0) -> list[dict[str, int]]:
    gaps, reached = [], 0
    for seg in sorted(segments, key=lambda s: s.start_ms):
        if seg.start_ms - reached >= MIN_GAP_MS:
            gaps.append({"start_ms": reached, "end_ms": seg.start_ms})
        reached = max(reached, seg.end_ms)
    if duration_ms - reached >= MIN_GAP_MS:
        gaps.append({"start_ms": reached, "end_ms": duration_ms})
    return gaps


def order_gaps(db, order_id, segments) -> list[dict[str, int]]:
    from app.repositories.orders import original_recordings

    return coverage_gaps(segments, sum(m.duration_seconds or 0 for m in original_recordings(db, order_id)) * 1000)


def require_confirmed(db, order_id, segments, confirmed: bool) -> int:
    """Silence is allowed, but someone has to say they listened to it. Returns the number of gaps."""
    from app.core.errors import DomainError

    gaps = order_gaps(db, order_id, segments)
    if gaps and not confirmed:
        raise DomainError(
            f"{len(gaps)} part(s) of the recording have no segment. Add them, or confirm there is nothing to transcribe.",
            code="COVERAGE_UNCONFIRMED",
        )
    return len(gaps)
