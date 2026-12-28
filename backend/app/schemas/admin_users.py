"""Admin user management: create accounts, invite links, approve pending, change roles."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

USERNAME_PATTERN = r"^[A-Za-z][A-Za-z0-9._-]{1,63}$"


class ManagedUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    username: str
    role: str
    skills: list[str] = Field(default_factory=list)
    status: str
    mfa_enabled: bool
    ai_enabled: bool = True
    must_change_password: bool = False
    created_at: datetime
    # False for staff who have no access role yet, so they can sign in but open nothing.
    has_access: bool = True
    # Staff only: the names of their roles, and what those let them do.
    access_roles: list[str] = Field(default_factory=list)
    permissions: list[str] = Field(default_factory=list)


class ManagedUserCreateOut(ManagedUserOut):
    """Returned after create — includes a shareable invite URL when send_invite was used."""

    invite_url: str | None = None


class ManagedUserIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    full_name: str = Field(min_length=2, max_length=200)
    username: str = Field(min_length=2, max_length=64, pattern=USERNAME_PATTERN)
    role: str = Field(max_length=40)
    skills: list[str] = Field(default_factory=list, max_length=20)
    # When send_invite is true, omit this — a placeholder is generated and the invitee sets their own.
    temporary_password: str | None = None
    send_invite: bool = True


class ManagedUserPatch(BaseModel):
    role: str | None = Field(default=None, max_length=40)
    skills: list[str] | None = Field(default=None, max_length=20)
    status: str | None = Field(default=None, max_length=20)
    ai_enabled: bool | None = None


class ApproveUserIn(BaseModel):
    """Approve a pending signup as this LexScribe role."""

    role: str = Field(max_length=40)
