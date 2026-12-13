"""Role definitions: permissions per role and where each role lands after sign-in.

The database role is the source of truth for every authorisation check. These permissions are also
written into session tokens as custom claims so the frontend can route and show the right UI.
"""

from app.models.enums import ADMIN_ROLES, WORKER_ROLES, UserRole

CLAIMS_NAMESPACE = "https://lexscribe.solutions/claims"

_WORKER_PERMISSIONS = ["worker:queue", "worker:editor", "worker:qa", "worker:earnings", "worker:profile"]
_ADMIN_PERMISSIONS = [
    "admin:orders",
    "admin:workers",
    "admin:assignments",
    "admin:redaction",
    "admin:qa",
    "admin:assessments",
    "admin:payroll",
    "admin:audit",
]

PERMISSIONS: dict[UserRole, list[str]] = {
    UserRole.CLIENT: ["client:orders", "client:uploads", "client:payments", "client:downloads"],
    UserRole.TRANSCRIBER: _WORKER_PERMISSIONS,
    UserRole.PROOFREADER: [*_WORKER_PERMISSIONS, "worker:review"],
    UserRole.CERTIFIER: [*_WORKER_PERMISSIONS, "worker:certify"],
    UserRole.ADMIN: _ADMIN_PERMISSIONS,
    # Super admin: everything admins can do, plus managing admins, roles and platform settings.
    UserRole.SUPER_ADMIN: [*_ADMIN_PERMISSIONS, "admin:users", "admin:roles", "admin:settings", "*"],
}


def home_for(role: UserRole) -> str:
    """Dashboard a role lands on after sign-in."""
    if role in ADMIN_ROLES:
        return "/admin"
    if role in WORKER_ROLES:
        return "/worker"
    return "/client"


def custom_claims(*, user_id: str, role: UserRole, email: str, full_name: str, username: str) -> dict:
    return {
        CLAIMS_NAMESPACE: {
            "uid": user_id,
            "role": role.value,
            "email": email,
            "name": full_name,
            "username": username,
            "permissions": PERMISSIONS[role],
            "home": home_for(role),
            "super_admin": role == UserRole.SUPER_ADMIN,
        }
    }
