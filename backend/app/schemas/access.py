"""Staff roles and who has them."""

import uuid

from pydantic import BaseModel, Field, model_validator


class RoleIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    permission_ids: list[str] = Field(max_length=200)


class RolePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    permission_ids: list[str] | None = Field(default=None, max_length=200)


class AssignIn(BaseModel):
    """No role takes the person's admin access away."""

    role_id: uuid.UUID | None = None
    # The ticks for this person. Left out, they get exactly what the role grants.
    permission_ids: list[str] | None = Field(default=None, max_length=200)
    super_admin: bool = False

    @model_validator(mode="after")
    def one_choice(self):
        if self.super_admin and self.role_id:
            raise ValueError("Choose a role or Super Admin, not both")
        return self
