"""Owned lead pipeline and intake attribution."""
from alembic import op
import sqlalchemy as sa
from app.migration_tools import permissions
revision="0040"
down_revision="0039"
branch_labels=None
depends_on=None

def upgrade():
    op.execute('\nCREATE TABLE leads (\n\tname VARCHAR(200) NOT NULL, \n\temail VARCHAR(320), \n\tcompany VARCHAR(200), \n\tphone VARCHAR(60), \n\towner_id UUID NOT NULL, \n\tclient_id UUID, \n\tchannel VARCHAR(80) NOT NULL, \n\tcampaign VARCHAR(120), \n\tstage VARCHAR(24) NOT NULL, \n\tcommercial_status VARCHAR(30), \n\tnotes TEXT NOT NULL, \n\topted_out BOOLEAN NOT NULL, \n\tfirst_response_at TIMESTAMP WITH TIME ZONE, \n\tqualified_at TIMESTAMP WITH TIME ZONE, \n\tfirst_payment_at TIMESTAMP WITH TIME ZONE, \n\tmerged_into_id UUID, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(owner_id) REFERENCES users (id), \n\tFOREIGN KEY(client_id) REFERENCES users (id), \n\tFOREIGN KEY(merged_into_id) REFERENCES leads (id)\n)\n\n')
    op.execute('\nCREATE TABLE lead_events (\n\tlead_id UUID NOT NULL, \n\tactor_id UUID, \n\tkind VARCHAR(50) NOT NULL, \n\tdetail JSON NOT NULL, \n\tevent_key VARCHAR(160), \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(lead_id) REFERENCES leads (id), \n\tFOREIGN KEY(actor_id) REFERENCES users (id), \n\tUNIQUE (event_key)\n)\n\n')
    op.execute('\nCREATE TABLE lead_followups (\n\tlead_id UUID NOT NULL, \n\tdue_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tnote TEXT NOT NULL, \n\tstatus VARCHAR(12) NOT NULL, \n\tcompleted_at TIMESTAMP WITH TIME ZONE, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(lead_id) REFERENCES leads (id)\n)\n\n')
    op.execute('\nCREATE TABLE lead_intake_tokens (\n\tlead_id UUID NOT NULL, \n\ttoken_hash VARCHAR(64) NOT NULL, \n\texpires_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tclient_id UUID, \n\trevoked BOOLEAN NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(lead_id) REFERENCES leads (id), \n\tUNIQUE (token_hash), \n\tFOREIGN KEY(client_id) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_leads_owner_id ON leads (owner_id)')
    op.execute('CREATE INDEX ix_leads_stage ON leads (stage)')
    op.execute('CREATE INDEX ix_leads_email ON leads (email)')
    op.execute('CREATE INDEX ix_lead_events_lead_id ON lead_events (lead_id)')
    op.execute('CREATE INDEX ix_lead_followups_due_at ON lead_followups (due_at)')
    op.execute('CREATE INDEX ix_lead_followups_lead_id ON lead_followups (lead_id)')
    op.add_column("orders", sa.Column("lead_id", sa.Uuid(), sa.ForeignKey("leads.id"), nullable=True))
    op.create_index("ix_orders_lead_id", "orders", ["lead_id"])
    permissions(op.get_bind(), [('leads.view', 'Leads', 'View owned leads'), ('leads.edit', 'Leads', 'Create leads and manage follow-ups'), ('leads.team', 'Leads', 'View team leads'), ('leads.manage', 'Leads', 'Assign owners and merge duplicates')], {"Social Operator": ["leads.view", "leads.edit"], "Social Lead": [e[0] for e in [('leads.view', 'Leads', 'View owned leads'), ('leads.edit', 'Leads', 'Create leads and manage follow-ups'), ('leads.team', 'Leads', 'View team leads'), ('leads.manage', 'Leads', 'Assign owners and merge duplicates')]]})

def downgrade():
    op.drop_index("ix_orders_lead_id",table_name="orders")
    op.drop_column("orders","lead_id")
    for table in ("lead_intake_tokens","lead_followups","lead_events","leads"):
        op.drop_table(table)
