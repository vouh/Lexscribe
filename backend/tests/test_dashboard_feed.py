"""Overview rows derive from scoped live work, not seeded UI examples."""
from app.models.enums import AssignmentStatus, UserRole
from tests.conftest import make_assignment, make_order, make_worker, token_for


def test_expert_feed_excludes_other_experts_and_finished_actions(client,db):
    first,second=make_worker(db),make_worker(db)
    mine=make_assignment(db,first,make_order(db,matter_name="My task"))
    make_assignment(db,second,make_order(db,matter_name="Private other task"))
    done=make_assignment(db,first,make_order(db,matter_name="Finished"),status=AssignmentStatus.COMPLETED)
    result=client.get('/api/v1/worker/overview/feed',headers=token_for(first))
    assert result.status_code==200
    data=result.json()
    assert "Private other task" not in result.text
    assert any(row['id']==str(mine.id) for row in data['actions'])
    assert not any(row['id']==str(done.id) for row in data['actions'])

def test_admin_review_action_is_removed_after_status_changes(client,db):
    admin,expert=make_worker(db,role=UserRole.ADMIN),make_worker(db)
    task=make_assignment(db,expert,make_order(db,matter_name="Review me"),status=AssignmentStatus.SUBMITTED_QA)
    url='/api/v1/admin/overview/feed'
    assert any(row['id']==str(task.id) for row in client.get(url,headers=token_for(admin)).json()['actions'])
    task.status=AssignmentStatus.COMPLETED;db.commit()
    assert not any(row['id']==str(task.id) for row in client.get(url,headers=token_for(admin)).json()['actions'])
