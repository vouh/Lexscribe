"""In-app notifications and separately numbered delivery volumes."""

import sqlalchemy as sa

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = depends_on = None


def _common():
    return [
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
    ]


def upgrade():
    op.create_table(
        "notifications",
        *_common(),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(60), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("href", sa.String(300), nullable=True),
        sa.Column("dedupe_key", sa.String(160), nullable=True),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
    op.create_index("ix_notifications_dedupe_key", "notifications", ["dedupe_key"])
    op.create_table(
        "delivery_volumes",
        *_common(),
        sa.Column("delivery_id", sa.Uuid(), sa.ForeignKey("delivery_versions.id"), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("first_page", sa.Integer(), nullable=False),
        sa.Column("last_page", sa.Integer(), nullable=False),
        sa.Column("pdf", sa.LargeBinary(), nullable=False),
        sa.Column("docx", sa.LargeBinary(), nullable=False),
        sa.Column("redacted_pdf", sa.LargeBinary(), nullable=True),
        sa.Column("redacted_docx", sa.LargeBinary(), nullable=True),
        sa.UniqueConstraint("delivery_id", "number", name="uq_delivery_volume_number"),
    )
    op.create_index("ix_delivery_volumes_delivery_id", "delivery_volumes", ["delivery_id"])


def downgrade():
    op.drop_table("delivery_volumes")
    op.drop_table("notifications")
