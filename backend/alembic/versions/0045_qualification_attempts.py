"""Qualification, timed attempts and training acknowledgements."""
from alembic import op
import sqlalchemy as sa
revision="0045"
down_revision="0044_templates"
branch_labels=None
depends_on=None

def upgrade():
    op.add_column("worker_profiles", sa.Column("previously_approved", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column("worker_profiles", sa.Column("qualification", sa.JSON(), server_default="{}", nullable=False))
    op.execute("UPDATE worker_profiles SET previously_approved = true WHERE verification_status = 'verified' AND onboarding_test_passed_at IS NOT NULL")
    op.add_column("assignments", sa.Column("supervised", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column("resource_notes", sa.Column("requires_acknowledgement", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column("mcq_results", sa.Column("grading_snapshot", sa.JSON(), server_default="{}", nullable=False))
    op.execute('\nCREATE TABLE assessment_attempts (\n\tworker_id UUID NOT NULL, \n\tassessment_id UUID NOT NULL, \n\tnumber INTEGER NOT NULL, \n\tstarted_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tdeadline TIMESTAMP WITH TIME ZONE, \n\tsubmitted_at TIMESTAMP WITH TIME ZONE, \n\tanswers JSON NOT NULL, \n\tsegments JSON NOT NULL, \n\tquestion_snapshot JSON NOT NULL, \n\tresult_id UUID, \n\trestored BOOLEAN NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tCONSTRAINT uq_attempt_number UNIQUE (worker_id, assessment_id, number), \n\tFOREIGN KEY(worker_id) REFERENCES users (id), \n\tFOREIGN KEY(assessment_id) REFERENCES mcq_assessment_sets (id), \n\tFOREIGN KEY(result_id) REFERENCES mcq_results (id)\n)\n\n')
    op.execute('CREATE INDEX ix_assessment_attempts_deadline ON assessment_attempts (deadline)')
    op.execute('CREATE INDEX ix_assessment_attempts_worker_id ON assessment_attempts (worker_id)')
    op.execute('\nCREATE TABLE qualification_records (\n\tworker_id UUID NOT NULL, \n\tmilestone VARCHAR(30) NOT NULL, \n\treviewer_id UUID NOT NULL, \n\tresult_id UUID, \n\tassignment_id UUID, \n\tevidence JSON NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(worker_id) REFERENCES users (id), \n\tFOREIGN KEY(reviewer_id) REFERENCES users (id), \n\tFOREIGN KEY(result_id) REFERENCES mcq_results (id), \n\tFOREIGN KEY(assignment_id) REFERENCES assignments (id)\n)\n\n')
    op.execute('CREATE INDEX ix_qualification_records_worker_id ON qualification_records (worker_id)')
    op.execute('\nCREATE TABLE resource_acknowledgements (\n\tworker_id UUID NOT NULL, \n\tresource_id UUID NOT NULL, \n\tsnapshot_hash VARCHAR(64) NOT NULL, \n\tsnapshot JSON NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(worker_id) REFERENCES users (id), \n\tFOREIGN KEY(resource_id) REFERENCES resource_notes (id)\n)\n\n')
    op.execute('CREATE INDEX ix_resource_acknowledgements_worker_id ON resource_acknowledgements (worker_id)')
    op.execute('\nCREATE TABLE module_completions (\n\tworker_id UUID NOT NULL, \n\tmodule_key VARCHAR(100) NOT NULL, \n\tevidence JSON NOT NULL, \n\tapproved_by UUID NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(worker_id) REFERENCES users (id), \n\tFOREIGN KEY(approved_by) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_module_completions_worker_id ON module_completions (worker_id)')

def downgrade():
    op.drop_table('module_completions')
    op.drop_table('resource_acknowledgements')
    op.drop_table('qualification_records')
    op.drop_table('assessment_attempts')
    op.drop_column("mcq_results","grading_snapshot")
    op.drop_column("resource_notes","requires_acknowledgement")
    op.drop_column("assignments","supervised")
    op.drop_column("worker_profiles","qualification")
    op.drop_column("worker_profiles","previously_approved")
