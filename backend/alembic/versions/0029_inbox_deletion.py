"""Notification dismissal and per-viewer support message deletion."""

import sqlalchemy as sa

from alembic import op

revision = "0029"
down_revision = "0028"
branch_labels = depends_on = None


def upgrade():
    op.add_column("notifications", sa.Column("deleted_at", sa.DateTime(timezone=True)))
    op.create_table("support_message_hidden",
        sa.Column("message_id", sa.Uuid(), sa.ForeignKey("support_messages.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("context", sa.String(16), primary_key=True))


def downgrade():
    op.drop_table("support_message_hidden")
    op.drop_column("notifications", "deleted_at")
