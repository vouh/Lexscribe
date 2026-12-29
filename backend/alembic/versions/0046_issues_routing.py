"""issues routing."""
from alembic import op
from app.migration_tools import permissions
revision='0046'
down_revision='0045'
branch_labels=None
depends_on=None

def upgrade():
    op.execute('\nCREATE TABLE operational_issues (\n\tkind VARCHAR(30) NOT NULL, \n\ttitle VARCHAR(200) NOT NULL, \n\tdescription TEXT NOT NULL, \n\traised_by UUID NOT NULL, \n\towner_id UUID, \n\tseverity VARCHAR(12) NOT NULL, \n\tstatus VARCHAR(20) NOT NULL, \n\toutcome VARCHAR(20), \n\tdecision TEXT, \n\tdecided_by UUID, \n\torder_id UUID, \n\tattempt_id UUID, \n\toriginal_snapshot JSON NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(raised_by) REFERENCES users (id), \n\tFOREIGN KEY(owner_id) REFERENCES users (id), \n\tFOREIGN KEY(decided_by) REFERENCES users (id), \n\tFOREIGN KEY(order_id) REFERENCES orders (id), \n\tFOREIGN KEY(attempt_id) REFERENCES assessment_attempts (id)\n)\n\n')
    op.execute('CREATE INDEX ix_operational_issues_kind ON operational_issues (kind)')
    op.execute('CREATE INDEX ix_operational_issues_raised_by ON operational_issues (raised_by)')
    op.execute('\nCREATE TABLE shift_handovers (\n\tsender_id UUID NOT NULL, \n\trecipient_id UUID NOT NULL, \n\topen_work JSON NOT NULL, \n\trisks TEXT NOT NULL, \n\tacknowledged_at TIMESTAMP WITH TIME ZONE, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(sender_id) REFERENCES users (id), \n\tFOREIGN KEY(recipient_id) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_shift_handovers_recipient_id ON shift_handovers (recipient_id)')
    permissions(op.get_bind(), [('issues.view', 'Operations', 'View incidents and appeals'), ('issues.edit', 'Operations', 'Manage incidents and handovers')])

def downgrade():
    op.drop_table('shift_handovers')
    op.drop_table('operational_issues')
