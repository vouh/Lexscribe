"""Social content, shifts and research."""
from alembic import op
from app.migration_tools import permissions
revision="0041"
down_revision="0040"
branch_labels=None
depends_on=None

def upgrade():
    op.execute('\nCREATE TABLE content_items (\n\ttitle VARCHAR(200) NOT NULL, \n\tbody TEXT NOT NULL, \n\tchannel VARCHAR(80) NOT NULL, \n\tcampaign VARCHAR(100), \n\towner_id UUID NOT NULL, \n\tstatus VARCHAR(24) NOT NULL, \n\tversion INTEGER NOT NULL, \n\tapproved_version INTEGER, \n\tapproved_hash VARCHAR(64), \n\tapprovals JSON NOT NULL, \n\tscheduled_at TIMESTAMP WITH TIME ZONE, \n\tpublished_url VARCHAR(1000), \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(owner_id) REFERENCES users (id)\n)\n\n')
    op.execute('\nCREATE TABLE rota_shifts (\n\tperson_id UUID NOT NULL, \n\tbackup_id UUID, \n\tstarts_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tends_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tplanning_timezone VARCHAR(64) NOT NULL, \n\tpod VARCHAR(80) NOT NULL, \n\tchannel VARCHAR(80) NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(person_id) REFERENCES users (id), \n\tFOREIGN KEY(backup_id) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_rota_shifts_person_id ON rota_shifts (person_id)')
    op.execute('CREATE INDEX ix_rota_shifts_starts_at ON rota_shifts (starts_at)')
    op.execute('\nCREATE TABLE research_entries (\n\towner_id UUID NOT NULL, \n\ttopic VARCHAR(200) NOT NULL, \n\tsource_url VARCHAR(1000) NOT NULL, \n\tfindings TEXT NOT NULL, \n\tweek VARCHAR(10) NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(owner_id) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_research_entries_owner_id ON research_entries (owner_id)')
    op.execute('CREATE INDEX ix_research_entries_week ON research_entries (week)')
    permissions(op.get_bind(), [('content.view', 'Social operations', 'View content and research'), ('content.edit', 'Social operations', 'Draft content and research'), ('content.review', 'Social operations', 'Review content'), ('content.approve', 'Social operations', 'Approve publication'), ('rota.view', 'Rota', 'View shifts'), ('rota.edit', 'Rota', 'Plan shifts')], {"Social Operator": ["content.view","content.edit","rota.view"], "Social Lead": [e[0] for e in [('content.view', 'Social operations', 'View content and research'), ('content.edit', 'Social operations', 'Draft content and research'), ('content.review', 'Social operations', 'Review content'), ('content.approve', 'Social operations', 'Approve publication'), ('rota.view', 'Rota', 'View shifts'), ('rota.edit', 'Rota', 'Plan shifts')]]})

def downgrade():
    for table in ("research_entries","rota_shifts","content_items"):op.drop_table(table)
