"""What a staff member may do in the admin dashboard.

The account type on `users.role` picks the dashboard. For admins, the access roles stored in the database say what
they can open and change there. Super admins can do everything. Every /admin endpoint names its permission.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AccessRole, AccessRolePermission, User, UserAccessRole
from app.models.enums import UserRole

# (id, section, label). Saved to the permissions table; the order here is the order on the Roles page.
CATALOG: tuple[tuple[str, str, str], ...] = (
    ("issues.view", "Operations", "View incidents and appeals"),
    ("issues.edit", "Operations", "Manage incidents and handovers"),
    ("content.view", "Social operations", "View content and research"),
    ("content.edit", "Social operations", "Draft content and research"),
    ("content.review", "Social operations", "Review content"),
    ("content.approve", "Social operations", "Approve publication"),
    ("rota.view", "Rota", "View shifts"),
    ("rota.edit", "Rota", "Plan shifts"),
    ("dashboard.view", "Overview", "View the overview"),
    ("tasks.view", "Tasks", "View tasks and their transcripts"),
    ("tasks.edit", "Tasks", "Create, edit, publish and change the status of tasks"),
    ("tasks.assign", "Tasks", "Assign experts and answer task claims"),
    ("tasks.delete", "Tasks", "Delete tasks"),
    ("orders.files", "Orders", "Open private case files, identities and transcripts"),
    ("orders.view", "Orders", "View orders and their files"),
    ("orders.edit", "Orders", "Move orders between stages, start work and decide corrections"),
    ("orders.quote", "Orders", "See and set client prices"),
    ("orders.send", "Orders", "Send finished transcripts to clients"),
    ("workers.view", "Experts", "View experts, ratings and the leaderboard"),
    ("workers.edit", "Experts", "Check qualifications and rate experts"),
    ("clients.view", "Clients", "View clients"),
    ("leads.view", "Leads", "View owned leads and commercial status"),
    ("leads.edit", "Leads", "Create leads and follow-ups"),
    ("leads.team", "Leads", "View the team's leads"),
    ("leads.manage", "Leads", "Assign, merge and opt out leads"),
    ("history.view", "History", "View work history"),
    ("qa.view", "QA review", "View transcripts waiting for review"),
    ("qa.approve", "QA review", "Approve transcripts, redactions and corrections"),
    ("assessments.view", "Assessments", "View assessments and scores"),
    ("assessments.edit", "Assessments", "Create and edit assessments"),
    ("assessments.grade", "Assessments", "Grade answers and change scores"),
    ("finance.view", "Finance", "View finance, client prices and margins"),
    ("finance.edit", "Finance", "Create invoices and set prices and pay rates"),
    ("finance.pay", "Finance", "Pay experts and adjust wallets"),
    ("finance.approve", "Finance", "Approve monthly settlement and currency conversions"),
    ("enquiries.view", "Enquiries", "View enquiries"),
    ("enquiries.edit", "Enquiries", "Update enquiries"),
    ("enquiries.delete", "Enquiries", "Delete enquiries"),
    ("support.view", "Support", "Read support chats"),
    ("support.edit", "Support", "Start and reply to support chats"),
    ("support.delete", "Support", "Delete support messages"),
    ("resources.view", "Resources", "View resources"),
    ("resources.edit", "Resources", "Add and edit resources"),
    ("resources.delete", "Resources", "Delete resources"),
    ("users.view", "Accounts", "View accounts"),
    ("users.edit", "Accounts", "Approve, create, change and suspend client and expert accounts"),
    ("audit.view", "Settings", "View the audit log"),
    ("settings.view", "Settings", "View notification emails"),
    ("settings.edit", "Settings", "Change notification emails and the AI switch"),
)
KNOWN = frozenset(item[0] for item in CATALOG)
VIEWS = frozenset(item for item in KNOWN if item.endswith(".view") or item == "orders.files")
# Seeing what clients pay. Without one of these, prices and margins are left out of orders, tasks and the overview.
PRICES = ("finance.view", "orders.quote")


def with_views(permissions) -> set[str]:
    """Editing or deleting in a section is useless without seeing it, so those include its view."""
    chosen = set(permissions) & KNOWN
    return chosen | {view for p in chosen if (view := f"{p.partition('.')[0]}.view") in KNOWN}


def permissions_for(db: Session, user: User) -> set[str]:
    if user.role == UserRole.SUPER_ADMIN:
        return set(KNOWN)
    if user.role != UserRole.ADMIN:
        return set()
    # Read every time, so a change to a role applies to the person's next request.
    if is_read_only(db, user):  # Checked first: Read Only next to another role still changes nothing.
        return set(VIEWS)
    held = (
        select(AccessRolePermission.permission_id)
        .join(UserAccessRole, UserAccessRole.role_id == AccessRolePermission.role_id)
        .where(UserAccessRole.user_id == user.id)
    )
    return with_views(db.scalars(held))


def is_read_only(db: Session, user: User) -> bool:
    if user.role != UserRole.ADMIN:
        return False
    held = select(AccessRole.id).join(UserAccessRole, UserAccessRole.role_id == AccessRole.id)
    return db.scalar(held.where(UserAccessRole.user_id == user.id, AccessRole.is_read_only).limit(1)) is not None


def can(db: Session, user: User, *permissions: str) -> bool:
    """Whether this person holds at least one of the permissions."""
    return user.role == UserRole.SUPER_ADMIN or not permissions_for(db, user).isdisjoint(permissions)


def hide_order_prices(order: dict) -> dict:
    """An order as seen by staff who may not see client prices. Payment status stays: it decides what can start."""
    if order.get("quote"):
        order["quote"] = {**order["quote"], "amount": None, "breakdown": None, "next_payment": None}
    for quote in order.get("quotes", []):
        quote.update(amount=None, breakdown=None, next_payment=None)
    if order.get("margin"):
        order["margin"] = {**order["margin"], "price": None, "margin": None, "margin_pct": None}
    return order
