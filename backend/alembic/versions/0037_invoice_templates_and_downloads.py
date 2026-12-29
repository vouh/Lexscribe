"""Saved invoice designs, and whether the client may download an order's transcript."""

import sqlalchemy as sa

from alembic import op

revision = "0037"
down_revision = "0036"
branch_labels = depends_on = None


def upgrade():
    op.add_column("orders", sa.Column("client_download", sa.String(10), nullable=False, server_default="auto"))
    op.create_table(
        "invoice_templates",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("design", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade():
    op.drop_table("invoice_templates")
    op.drop_column("orders", "client_download")
