"""Public surface contracts: password recovery and email OTP."""

from pydantic import BaseModel, Field


class PasswordRecoveryIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class PasswordResetIn(BaseModel):
    token: str = Field(min_length=10)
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


class SessionOut(BaseModel):
    """Who is signed in, and where they belong. `home` is the dashboard for their role."""

    email: str
    full_name: str
    role: str
    home: str
    permissions: list[str]
    super_admin: bool
