"""Monthly settlement snapshots, approval and approved currency conversion evidence."""
import sqlalchemy as sa
from alembic import op
from app.migration_tools import permissions
revision = "0039"
down_revision = "0038"
branch_labels = depends_on = None

def upgrade():
    op.add_column("wallet_transactions", sa.Column("source_amount", sa.Numeric(14,2), nullable=True))
    op.add_column("wallet_transactions", sa.Column("source_currency", sa.String(3), nullable=True))
    op.execute("""CREATE TABLE settlement_batches (
	month VARCHAR(7) NOT NULL, 
	status VARCHAR(12) NOT NULL, 
	closed_by UUID, 
	closed_at TIMESTAMP WITH TIME ZONE, 
	approved_by UUID, 
	approved_at TIMESTAMP WITH TIME ZONE, 
	paid_by UUID, 
	paid_at TIMESTAMP WITH TIME ZONE, 
	transfer_reference VARCHAR(200), 
	rates JSON NOT NULL, 
	snapshot_history JSON NOT NULL, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	UNIQUE (month), 
	FOREIGN KEY(closed_by) REFERENCES users (id), 
	FOREIGN KEY(approved_by) REFERENCES users (id), 
	FOREIGN KEY(paid_by) REFERENCES users (id)
)""")
    op.execute("""CREATE TABLE settlement_lines (
	batch_id UUID NOT NULL, 
	worker_id UUID NOT NULL, 
	currency VARCHAR(3) NOT NULL, 
	payout_currency VARCHAR(3) NOT NULL, 
	ready NUMERIC(14, 2) NOT NULL, 
	balance NUMERIC(14, 2) NOT NULL, 
	held NUMERIC(14, 2) NOT NULL, 
	disputed NUMERIC(14, 2) NOT NULL, 
	adjustments NUMERIC(14, 2) NOT NULL, 
	original_amount NUMERIC(14, 2) NOT NULL, 
	rate NUMERIC(18, 8), 
	rate_source VARCHAR(200), 
	fee NUMERIC(14, 2) NOT NULL, 
	payout_amount NUMERIC(14, 2), 
	allocations JSON NOT NULL, 
	payout_id UUID, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_settlement_worker_currency UNIQUE (batch_id, worker_id, currency), 
	FOREIGN KEY(batch_id) REFERENCES settlement_batches (id), 
	FOREIGN KEY(worker_id) REFERENCES users (id), 
	FOREIGN KEY(payout_id) REFERENCES wallet_transactions (id)
)""")
    op.execute('CREATE INDEX ix_settlement_lines_batch_id ON settlement_lines (batch_id)')
    op.execute('CREATE INDEX ix_settlement_lines_worker_id ON settlement_lines (worker_id)')
    permissions(op.get_bind(), [("finance.approve", "Finance", "Approve monthly settlement and currency conversions")])

def downgrade():
    op.drop_table("settlement_lines")
    op.drop_table("settlement_batches")
    op.drop_column("wallet_transactions", "source_currency")
    op.drop_column("wallet_transactions", "source_amount")
