"""Admin-only worker rankings from recorded assessments and reviews."""

import uuid

from pydantic import BaseModel, ConfigDict


class LeaderboardRowOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    worker_id: uuid.UUID
    display_name: str
    assessment_score: float | None
    qa_index: float | None
    review_stars: float | None = None
    review_score: float | None = None
    composite: float
    rank: int
    anonymized: bool = False
