"""Explicit, bounded bulk selections. Never interpret an empty list as delete-all."""

import uuid

from pydantic import BaseModel, Field


class DeleteIds(BaseModel):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=200)
