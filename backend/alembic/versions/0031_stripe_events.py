"""Stripe event log and refunded amounts."""

import sqlalchemy as sa

from alembic import op

revision = "0031"
down_revision = "0030"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "stripe_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.Column("event_id", sa.String(200), nullable=False, unique=True),
        sa.Column("type", sa.String(80), nullable=False),
        sa.Column("outcome", sa.String(20), nullable=False),
        sa.Column("quote_id", sa.Uuid(), sa.ForeignKey("quotes.id"), nullable=False, index=True),
        sa.Column("stage", sa.String(20)),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("payment_intent_id", sa.String(200), index=True),
        sa.Column("reason", sa.String(300)),
        sa.Column("livemode", sa.Boolean(), nullable=False),
    )
    op.add_column("quotes", sa.Column("refunded_cents", sa.Integer(), server_default="0", nullable=False))
    op.add_column("quotes", sa.Column("refunded_from", sa.String(30)))


def downgrade():
    op.drop_column("quotes", "refunded_from")
    op.drop_column("quotes", "refunded_cents")
    op.drop_table("stripe_events")
