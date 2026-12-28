"""Several access roles per person."""

import sqlalchemy as sa

from alembic import op

revision = "0033"
down_revision = "0032"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "user_access_roles",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("role_id", sa.Uuid(), sa.ForeignKey("access_roles.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_user_access_roles_role_id", "user_access_roles", ["role_id"])
    op.execute("INSERT INTO user_access_roles (user_id, role_id) "
               "SELECT id, access_role_id FROM users WHERE access_role_id IS NOT NULL")  # fmt: skip
    # users.access_role_id stays, unused, so an API still running the previous version keeps working during an update.


def downgrade():
    op.execute("UPDATE users SET access_role_id = (SELECT role_id FROM user_access_roles "
               "WHERE user_id = users.id ORDER BY role_id LIMIT 1)")  # fmt: skip
    op.drop_table("user_access_roles")
