"""worker pay fields, payment tiers, wallets

Revision ID: 0003
Revises: 0002
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("worker_profiles", sa.Column("country", sa.String(length=64), nullable=True))
    op.add_column("worker_profiles", sa.Column("phone", sa.String(length=32), nullable=True))
    op.add_column("worker_profiles", sa.Column("residence", sa.String(length=200), nullable=True))
    op.add_column(
        "worker_profiles",
        sa.Column("pay_tier", sa.String(length=64), server_default="unassigned", nullable=False),
    )
    op.add_column(
        "worker_profiles",
        sa.Column("payout_currency", sa.String(length=3), server_default="USD", nullable=False),
    )
    op.add_column("worker_profiles", sa.Column("mobile_money_name", sa.String(length=60), nullable=True))
    op.add_column("worker_profiles", sa.Column("mobile_money_provider", sa.String(length=32), nullable=True))

    op.create_table(
        "payment_tiers",
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("rate", sa.Numeric(12, 2), nullable=False),
        sa.Column(
            "unit",
            sa.Enum(
                "per_hour",
                "per_day",
                "per_week",
                "per_month",
                "per_task",
                name="paymenttierunit",
                native_enum=False,
                length=40,
            ),
            nullable=False,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("applies_to", sa.String(length=16), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "rate_table_entries",
        sa.Column("worker_id", sa.Uuid(), nullable=True),
        sa.Column("pay_tier", sa.String(length=64), nullable=True),
        sa.Column("rate_type", sa.String(length=40), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("change_reason", sa.Text(), nullable=True),
        sa.Column("approved_by", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["approved_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["worker_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_rate_table_entries_worker_id", "rate_table_entries", ["worker_id"])
    op.create_index("ix_rate_table_entries_pay_tier", "rate_table_entries", ["pay_tier"])

    op.create_table(
        "wallets",
        sa.Column("worker_id", sa.Uuid(), nullable=False),
        sa.Column("balance", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["worker_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("worker_id"),
    )
    op.create_index("ix_wallets_worker_id", "wallets", ["worker_id"])

    op.create_table(
        "wallet_transactions",
        sa.Column("wallet_id", sa.Uuid(), nullable=False),
        sa.Column("worker_id", sa.Uuid(), nullable=False),
        sa.Column(
            "tx_type",
            sa.Enum("payroll_credit", "adjustment", "payout", name="wallettxtype", native_enum=False, length=40),
            nullable=False,
        ),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("payroll_record_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["payroll_record_id"], ["payroll_records.id"]),
        sa.ForeignKeyConstraint(["wallet_id"], ["wallets.id"]),
        sa.ForeignKeyConstraint(["worker_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_wallet_transactions_wallet_id", "wallet_transactions", ["wallet_id"])
    op.create_index("ix_wallet_transactions_worker_id", "wallet_transactions", ["worker_id"])
    op.create_index("ix_wallet_transactions_payroll_record_id", "wallet_transactions", ["payroll_record_id"])
    op.execute(
        """
        CREATE UNIQUE INDEX uq_wallet_tx_payroll_record_credit
        ON wallet_transactions (worker_id, payroll_record_id)
        WHERE tx_type = 'payroll_credit' AND payroll_record_id IS NOT NULL
        """
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_wallet_tx_payroll_record_credit")
    op.drop_table("wallet_transactions")
    op.drop_table("wallets")
    op.drop_table("rate_table_entries")
    op.drop_table("payment_tiers")
    op.drop_column("worker_profiles", "mobile_money_provider")
    op.drop_column("worker_profiles", "mobile_money_name")
    op.drop_column("worker_profiles", "payout_currency")
    op.drop_column("worker_profiles", "pay_tier")
    op.drop_column("worker_profiles", "residence")
    op.drop_column("worker_profiles", "phone")
    op.drop_column("worker_profiles", "country")
