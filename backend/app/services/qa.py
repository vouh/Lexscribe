"""One transparent 100-point quality score (ops plan v1.1 §06-07)."""

from dataclasses import dataclass
from decimal import Decimal

WEIGHTS = {"accuracy": 0.40, "formatting": 0.25, "verification": 0.20, "first_pass": 0.15}
QUALITY_WINDOW = 10  # most recent eligible reviewed jobs
PROVISIONAL_BELOW = 3  # fewer scored jobs than this = provisional tier

ERROR_CATEGORIES = (
    "omission",
    "invented_text",
    "mishearing",
    "speaker_id",
    "terminology",
    "timestamp",
    "formatting",
    "punctuation",
    "redaction",
)


@dataclass(frozen=True)
class QualityIndex:
    value: float | None  # None = not scored
    scored_jobs: int
    tier: str  # S · A · B · C · provisional


def job_score(
    accuracy: float | None, formatting: float | None, verification: float | None, first_pass: float | None
) -> float | None:
    """Weighted job score, or None when any dimension lacks evidence (never an assumed zero)."""
    parts = {"accuracy": accuracy, "formatting": formatting, "verification": verification, "first_pass": first_pass}
    if any(v is None for v in parts.values()):
        return None
    for name, v in parts.items():
        if not 0 <= float(v) <= 100:
            raise ValueError(f"{name} must be between 0 and 100")
    total = sum(float(parts[k]) * w for k, w in WEIGHTS.items())
    return float(round(Decimal(str(total)), 2))


def tier_for(index: float | None, scored_jobs: int) -> str:
    if index is None or scored_jobs < PROVISIONAL_BELOW:
        return "provisional"
    if index >= 95:
        return "S"
    if index >= 90:
        return "A"
    if index >= 80:
        return "B"
    return "C"


def quality_index(recent_scores: list[float | None]) -> QualityIndex:
    """Mean of the most recent ten scored jobs. Pass scores newest first."""
    scored = [float(s) for s in recent_scores if s is not None][:QUALITY_WINDOW]
    value = round(sum(scored) / len(scored), 2) if scored else None
    return QualityIndex(value=value, scored_jobs=len(scored), tier=tier_for(value, len(scored)))
