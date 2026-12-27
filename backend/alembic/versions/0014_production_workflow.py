"""Saved intake, quotes, payment events, delivery versions, revisions and lint history."""

import sqlalchemy as sa

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = depends_on = None


def upgrade():
    # Historic seeded/internal tasks retain their existing financial authorization.
    op.add_column(
        "orders",
        sa.Column("commercial_gate_required", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.alter_column("orders", "commercial_gate_required", server_default=sa.true())
    op.add_column("qa_reviews", sa.Column("source_hash", sa.String(64), nullable=True))
    op.add_column(
        "payroll_records", sa.Column("currency", sa.String(3), nullable=False, server_default="USD")
    )
    op.add_column(
        "worker_profiles", sa.Column("jurisdictions", sa.JSON(), nullable=False, server_default='["Texas"]')
    )
    op.add_column(
        "worker_profiles",
        sa.Column(
            "transcript_types",
            sa.JSON(),
            nullable=False,
            server_default='["texas_ufm", "federal", "plain_verbatim"]',
        ),
    )

    def common():
        return [
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        ]

    def order_id():
        return sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), nullable=False)

    op.create_table(
        "order_intakes",
        *common(),
        order_id(),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.UniqueConstraint("order_id"),
    )
    op.create_table(
        "quotes",
        *common(),
        order_id(),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("breakdown", sa.JSON(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("payment_status", sa.String(30), nullable=False),
        sa.Column("checkout_session_id", sa.String(200), unique=True, nullable=True),
        sa.Column("payment_intent_id", sa.String(200), nullable=True),
        sa.Column("payment_plan", sa.String(20), nullable=False),
        sa.Column("balance_session_id", sa.String(200), unique=True, nullable=True),
        sa.Column("balance_payment_intent_id", sa.String(200), nullable=True),
    )
    op.create_index("ix_quotes_order_id", "quotes", ["order_id"])
    op.create_table(
        "payment_events",
        *common(),
        sa.Column("provider_id", sa.String(200), nullable=False, unique=True),
        sa.Column("quote_id", sa.Uuid(), sa.ForeignKey("quotes.id"), nullable=False),
    )
    op.create_table(
        "delivery_versions",
        *common(),
        order_id(),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("source_hash", sa.String(64), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("artifacts", sa.JSON(), nullable=False),
        sa.Column("pdf", sa.LargeBinary(), nullable=False),
        sa.Column("docx", sa.LargeBinary(), nullable=False),
        sa.Column("redacted_pdf", sa.LargeBinary(), nullable=True),
        sa.Column("redacted_docx", sa.LargeBinary(), nullable=True),
        sa.Column("approved_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.UniqueConstraint("order_id", "version", name="uq_delivery_order_version"),
    )
    op.create_index("ix_delivery_versions_order_id", "delivery_versions", ["order_id"])
    op.create_table(
        "revision_requests",
        *common(),
        order_id(),
        sa.Column("delivery_id", sa.Uuid(), sa.ForeignKey("delivery_versions.id"), nullable=False),
        sa.Column("requested_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("decision_notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_revision_requests_order_id", "revision_requests", ["order_id"])
    op.create_table(
        "format_reports",
        *common(),
        order_id(),
        sa.Column("worker_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("source_hash", sa.String(64), nullable=False),
    )
    op.create_index("ix_format_reports_order_id", "format_reports", ["order_id"])


def downgrade():
    for name in (
        "format_reports",
        "revision_requests",
        "delivery_versions",
        "payment_events",
        "quotes",
        "order_intakes",
    ):
        op.drop_table(name)
    op.drop_column("orders", "commercial_gate_required")
    op.drop_column("qa_reviews", "source_hash")
    op.drop_column("payroll_records", "currency")
    op.drop_column("worker_profiles", "transcript_types")
    op.drop_column("worker_profiles", "jurisdictions")
