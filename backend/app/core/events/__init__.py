"""In-process event bus. Subscribers run after the emitting transaction commits.

Long work (render, notify, transcribe) is queued to Celery by subscribers, never done inline.
"""

from collections import defaultdict
from collections.abc import Callable
from typing import Any

Handler = Callable[[dict[str, Any]], None]

_subscribers: dict[str, list[Handler]] = defaultdict(list)

# Event names
TRANSCRIPT_SUBMITTED = "transcript.submitted"
ASSIGNMENT_ACCEPTED = "assignment.accepted"
ASSIGNMENT_DECLINED = "assignment.declined"
DRAFT_READY = "draft.ready"


def subscribe(event: str, handler: Handler) -> None:
    _subscribers[event].append(handler)


def emit(event: str, payload: dict[str, Any]) -> None:
    for handler in _subscribers[event]:
        handler(payload)
