"""Resource notes shown on Worker Resources; authored by admins."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ResourceNoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    body: str
    category: str
    link_url: str | None
    sort_order: int
    is_published: bool
    created_at: datetime


class ResourceNoteIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=1)
    category: str = Field(default="general", max_length=64)
    link_url: str | None = Field(default=None, max_length=500)
    sort_order: int = 0
    is_published: bool = True


class ResourceNotePatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    body: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, max_length=64)
    link_url: str | None = Field(default=None, max_length=500)
    sort_order: int | None = None
    is_published: bool | None = None
