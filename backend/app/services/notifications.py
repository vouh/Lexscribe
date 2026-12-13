"""Notification content: transactional email templates (SDD §18). Delivery is core/adapters/email.py."""

from __future__ import annotations


def render_password_recovery_html(*, name: str, setup_url: str) -> str:
    safe_name = name or "there"
    return f"""<!DOCTYPE html>
<html><body style="font-family:Mulish,system-ui,sans-serif;background:#FEFAF4;padding:32px;color:#1D224C">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #EADFD0">
    <p style="font-size:12px;letter-spacing:.2em;color:#B8432A;font-weight:700;text-transform:uppercase">LexScribe Solutions</p>
    <h1 style="font-family:Georgia,serif;font-size:28px;margin:8px 0 16px">Reset your password</h1>
    <p>Hi {safe_name},</p>
    <p>We received a request to reset your LexScribe password. This link expires in 1 hour.</p>
    <p style="margin:28px 0"><a href="{setup_url}" style="background:#F0A401;color:#1D224C;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Choose a new password</a></p>
    <p style="font-size:13px;color:#66688F">If you did not ask for this, you can ignore this email.</p>
  </div>
</body></html>"""


def render_password_recovery_text(*, name: str, setup_url: str) -> str:
    return (
        f"Hi {name or 'there'},\n\n"
        f"Reset your LexScribe password (expires in 1 hour):\n{setup_url}\n\n"
        "If you did not ask for this, ignore this email.\n"
    )


def render_account_invite_html(*, name: str, setup_url: str, role_label: str) -> str:
    safe_name = name or "there"
    return f"""<!DOCTYPE html>
<html><body style="font-family:Mulish,system-ui,sans-serif;background:#FEFAF4;padding:32px;color:#1D224C">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #EADFD0">
    <p style="font-size:12px;letter-spacing:.2em;color:#B8432A;font-weight:700;text-transform:uppercase">LexScribe Solutions</p>
    <h1 style="font-family:Georgia,serif;font-size:28px;margin:8px 0 16px">You have been invited</h1>
    <p>Hi {safe_name},</p>
    <p>You have been invited as {role_label} on LexScribe. Choose your password to finish setup. This link expires in 3 days.</p>
    <p style="margin:28px 0"><a href="{setup_url}" style="background:#F0A401;color:#1D224C;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Set your password</a></p>
    <p style="font-size:13px;color:#66688F">If you were not expecting this, you can ignore this email.</p>
  </div>
</body></html>"""


def render_account_invite_text(*, name: str, setup_url: str, role_label: str) -> str:
    return (
        f"Hi {name or 'there'},\n\n"
        f"You have been invited as {role_label} on LexScribe.\n"
        f"Set your password (expires in 3 days):\n{setup_url}\n\n"
        "If you were not expecting this, ignore this email.\n"
    )


def render_otp_html(*, name: str, code: str, purpose: str) -> str:
    return f"""<!DOCTYPE html>
<html><body style="font-family:Mulish,system-ui,sans-serif;background:#FEFAF4;padding:32px;color:#1D224C">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #EADFD0">
    <p style="font-size:12px;letter-spacing:.2em;color:#B8432A;font-weight:700;text-transform:uppercase">LexScribe Solutions</p>
    <h1 style="font-family:Georgia,serif;font-size:28px;margin:8px 0 16px">{purpose}</h1>
    <p>Hi {name or 'there'}, your verification code is:</p>
    <p style="font-size:36px;letter-spacing:.3em;font-weight:700;margin:24px 0">{code}</p>
    <p style="font-size:13px;color:#66688F">This code expires in 10 minutes. Do not share it.</p>
  </div>
</body></html>"""


def render_otp_text(*, name: str, code: str, purpose: str) -> str:
    return f"Hi {name or 'there'},\n\n{purpose}\nCode: {code}\n\nExpires in 10 minutes.\n"
