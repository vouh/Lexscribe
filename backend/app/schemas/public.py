"""Public surface contracts: password recovery and email OTP."""

from typing import Literal

from pydantic import BaseModel, Field


class PasswordRecoveryIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class PasswordResetIn(BaseModel):
    # Redis one-time token (?token=) or signed invite JWT (?invite=)
    token: str | None = Field(default=None, min_length=10)
    invite: str | None = Field(default=None, min_length=10)
    new_password: str = Field(min_length=8)


class OtpChallengeIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    scope: str = "login"
    resend: bool = False


class OtpVerifyIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    scope: str = "login"
    code: str = Field(min_length=4, max_length=8)


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=200)
    # Emailed code, sent on the second attempt after an MFA_REQUIRED answer.
    code: str | None = Field(default=None, max_length=8)


class GoogleFinishIn(BaseModel):
    code: str = Field(min_length=1, max_length=2000)
    state: str = Field(min_length=1, max_length=200)


class GoogleCodeIn(BaseModel):
    # Left out to email a fresh code.
    code: str | None = Field(default=None, max_length=8)


class RegisterIn(BaseModel):
    intake_token: str | None = Field(default=None, max_length=100)
    """Self-registration. Account stays PENDING until an admin approves and assigns the role."""

    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=200)
    full_name: str = Field(min_length=2, max_length=200)
    username: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z][A-Za-z0-9._-]{1,63}$")
    # "client" or "expert" (a worker). An admin picks the working role on approval.
    role: str = Field(default="client", max_length=40)
    # Issued by POST /public/register/verify once the emailed code is confirmed.
    email_proof: str = Field(min_length=10)


class RegisterStartIn(BaseModel):
    email: str = Field(min_length=3, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class RegisterStartOut(BaseModel):
    ok: bool
    resends_remaining: int


class RegisterVerifyIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class RegisterVerifyOut(BaseModel):
    email_proof: str


class UsernameCheckIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    username: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z][A-Za-z0-9._-]{1,63}$")
    # Only someone who has verified an email may ask, so names cannot be harvested anonymously.
    email_proof: str = Field(min_length=10)


class RegisterOut(BaseModel):
    ok: bool = True
    status: str = "pending"
    username: str
    message: str


class SessionOut(BaseModel):
    """Who is signed in, and where they belong. `home` is the dashboard for their role."""

    email: str
    full_name: str
    username: str
    role: str
    home: str
    permissions: list[str]
    super_admin: bool
    # Staff with the Read Only role: every page, no changes.
    read_only: bool = False
    must_change_password: bool = False


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=8, max_length=200)


class GoogleOut(BaseModel):
    """`session` once signed in. `code_required` after a code was emailed. `no_account` carries what sign-up needs."""

    status: Literal["signed_in", "code_required", "no_account"]
    session: SessionOut | None = None
    email: str | None = None
    full_name: str | None = None
    email_proof: str | None = None
