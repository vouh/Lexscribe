import pytest

from app.core.adapters import transcription
from app.core.errors import InvalidTransition
from app.core.orchestration import transition
from app.models import Order
from app.models.enums import OrderStatus
from app.redaction import find_tags
from app.services.qa import job_score, quality_index


def test_job_score_weights():
    assert job_score(100, 100, 100, 100) == 100
    assert job_score(90, 80, 70, 60) == 79.0


def test_job_score_missing_dimension_is_not_scored():
    assert job_score(90, None, 70, 60) is None


def test_quality_index_tiers():
    assert quality_index([96, 97, 95]).tier == "S"
    assert quality_index([91, 92, 90]).tier == "A"
    assert quality_index([99, 99]).tier == "provisional"
    assert quality_index([None, None]).value is None


def test_quality_index_uses_ten_most_recent():
    q = quality_index([100] * 10 + [0] * 5)
    assert q.value == 100 and q.scored_jobs == 10


def test_find_tags():
    assert [(t.value, o) for t, o in find_tags("born {{SENS:DOB}} in {{SENS:ADDRESS}}")] == [("DOB", 5), ("ADDRESS", 21)]
    with pytest.raises(ValueError):
        find_tags("{{SENS:NOPE}}")


def test_state_machine_blocks_skips():
    order = Order(reference="LS-1", status=OrderStatus.DRAFT_IN_PROGRESS)
    with pytest.raises(InvalidTransition):
        transition(order, OrderStatus.DELIVERED)
    assert transition(order, OrderStatus.VERIFICATION) == OrderStatus.DRAFT_IN_PROGRESS


def test_ai_off_blocks_every_model():
    order = Order(reference="LS-2", ai_authorized=False, external_ai_authorized=False)
    with pytest.raises(transcription.AiNotPermitted):
        transcription.check_permitted(order, "qwen3-asr")


def test_external_models_need_explicit_authorisation():
    order = Order(reference="LS-3", ai_authorized=True, external_ai_authorized=False)
    transcription.check_permitted(order, "qwen3-asr")  # self-hosted is fine
    with pytest.raises(transcription.AiNotPermitted):
        transcription.check_permitted(order, "assemblyai-universal")
