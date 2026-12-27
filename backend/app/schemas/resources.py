"""Resource notes shown on Worker Resources; authored by admins."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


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
    audience: Literal["client", "worker"]
    attachment_name: str | None
    attachment_mime: str | None
    attachment_size: int | None
    attachment_status: str | None


class ResourceLink(BaseModel):
    @field_validator("link_url", check_fields=False)
    @classmethod
    def safe_link(cls, value):
        from urllib.parse import urlsplit

        if not value:
            return None
        value = value.strip()
        if not value:
            return None
        parsed = urlsplit(value)
        if "\\" in value or any(ord(c) < 32 for c in value):
            raise ValueError("Use an HTTPS link or an internal page path")
        if value.startswith("/") and not value.startswith("//"):
            return value
        if parsed.scheme in {"https", "http"} and parsed.netloc:
            return value
        raise ValueError("Use an HTTPS link or an internal page path")


class ResourceNoteIn(ResourceLink):
    audience: Literal["client", "worker"] = "worker"
    title: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=1)
    category: str = Field(default="general", max_length=64)
    link_url: str | None = Field(default=None, max_length=500)
    sort_order: int = 0
    is_published: bool = True


class ResourceNotePatch(ResourceLink):
    audience: Literal["client", "worker"] | None = None
    title: str | None = Field(default=None, min_length=2, max_length=200)
    body: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, max_length=64)
    link_url: str | None = Field(default=None, max_length=500)
    sort_order: int | None = None
    is_published: bool | None = None


class ResourceUploadIn(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    mime_type: Literal[
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "image/png",
        "image/jpeg",
        "image/webp",
    ]
    size_bytes: int = Field(gt=0, le=10_000_000)
