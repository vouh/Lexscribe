"""Staff permissions and roles in the database. Existing admins keep full access through the Admin role."""

import uuid

import sqlalchemy as sa

from alembic import op

revision = "0032"
down_revision = "0031"
branch_labels = depends_on = None

# A fixed copy: the API keeps this table in line with app/services/access.py when it starts.
SECTIONS = {
    "dashboard": ["view"],
    "tasks": ["view", "edit", "assign", "delete"],
    "orders": ["view", "edit", "quote", "send"],
    "workers": ["view", "edit"],
    "clients": ["view"],
    "history": ["view"],
    "qa": ["view", "approve"],
    "assessments": ["view", "edit", "grade"],
    "finance": ["view", "edit", "pay"],
    "enquiries": ["view", "edit", "delete"],
    "support": ["view", "edit", "delete"],
    "resources": ["view", "edit", "delete"],
    "users": ["view", "edit"],
    "audit": ["view"],
    "settings": ["view", "edit"],
}
ALL = [f"{section}.{action}" for section, actions in SECTIONS.items() for action in actions]
# Starting points. They can all be renamed, changed or deleted on the Roles page.
STARTERS = {
    "Admin": ALL,
    "Operations Manager": [p for p in ALL if p.split(".")[0] in
                           {"dashboard", "tasks", "orders", "workers", "clients", "history", "qa", "enquiries", "support", "resources"}],
    "QA Lead": ["dashboard.view", "tasks.view", "orders.view", "workers.view", "workers.edit", "history.view", "qa.view", "qa.approve",
                "assessments.view", "assessments.edit", "assessments.grade", "resources.view"],
    "Finance": ["dashboard.view", "orders.view", "orders.quote", "clients.view", "history.view", "finance.view", "finance.edit", "finance.pay"],
    "Support Agent": ["orders.view", "clients.view", "enquiries.view", "enquiries.edit", "support.view", "support.edit", "resources.view"],
}  # fmt: skip


def upgrade():
    permissions = op.create_table(
        "permissions",
        sa.Column("id", sa.String(80), primary_key=True),
        sa.Column("category", sa.String(80), nullable=False),
        sa.Column("label", sa.String(160), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
    )
    roles = op.create_table(
        "access_roles",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.Column("name", sa.String(80), nullable=False, unique=True),
        sa.Column("is_read_only", sa.Boolean(), nullable=False),
        sa.Column("base_role_id", sa.Uuid(), sa.ForeignKey("access_roles.id", ondelete="CASCADE")),
    )
    links = op.create_table(
        "access_role_permissions",
        sa.Column("role_id", sa.Uuid(), sa.ForeignKey("access_roles.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("permission_id", sa.String(80), sa.ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True),
    )
    op.add_column("users", sa.Column("access_role_id", sa.Uuid(), nullable=True))
    op.create_foreign_key("fk_users_access_role_id", "users", "access_roles", ["access_role_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_users_access_role_id", "users", ["access_role_id"])

    op.bulk_insert(permissions, [
        {"id": p, "category": p.split(".")[0].capitalize(), "label": p.replace(".", " "), "sort_order": n} for n, p in enumerate(ALL)
    ])  # fmt: skip
    ids = {name: uuid.uuid4() for name in [*STARTERS, "Read Only"]}
    op.bulk_insert(roles, [{"id": key, "name": name, "is_read_only": name == "Read Only"} for name, key in ids.items()])
    op.bulk_insert(links, [
        {"role_id": ids[name], "permission_id": p} for name, granted in STARTERS.items() for p in granted
    ])  # fmt: skip
    users = sa.table("users", sa.column("role", sa.String()), sa.column("access_role_id", sa.Uuid()))
    op.execute(users.update().where(users.c.role == "admin").values(access_role_id=ids["Admin"]))


def downgrade():
    op.drop_index("ix_users_access_role_id", table_name="users")
    op.drop_constraint("fk_users_access_role_id", "users", type_="foreignkey")
    op.drop_column("users", "access_role_id")
    op.drop_table("access_role_permissions")
    op.drop_table("access_roles")
    op.drop_table("permissions")
