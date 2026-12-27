"""Transcription provider boundary (Core 1 adapters): the adapter interface, the registry of the five
benchmark candidates, and the confidentiality gate (Tech Stack §1.1, ops plan §04).

Provider implementations live in app/ai/providers/; the chosen model plugs in here without touching workflow code.
"""

from collections.abc import Callable
from dataclasses import dataclass
from functools import partial
from typing import Protocol

from app.core.config import get_settings
from app.models import Order


@dataclass(frozen=True)
class DraftSegment:
    start_ms: int
    end_ms: int
    speaker_label: str | None
    text: str
    confidence: float | None  # 0-1


@dataclass(frozen=True)
class DraftWord:
    start_ms: int | None
    end_ms: int | None
    speaker_label: str | None
    text: str
    confidence: float | None = None


@dataclass(frozen=True)
class DraftResult:
    model: str
    segments: list[DraftSegment]
    words: list[DraftWord] | None = None
    timing_estimated: bool = False


class TranscriptionAdapter(Protocol):
    name: str
    # True when audio never leaves the controlled environment (open-weight, self-hosted).
    self_hosted: bool

    def transcribe(self, media_url: str, *, speakers_expected: int | None = None) -> DraftResult: ...


@dataclass(frozen=True)
class Candidate:
    key: str
    label: str
    self_hosted: bool


# The five benchmark candidates. Only candidates with a registered factory can run.
CANDIDATES: dict[str, Candidate] = {
    c.key: c
    for c in (
        Candidate("assemblyai-universal", "AssemblyAI Universal-3.5 Pro", self_hosted=False),
        Candidate("gpt-4o-transcribe", "OpenAI GPT-4o Transcribe", self_hosted=False),
        Candidate("qwen3-asr", "Qwen3-ASR 1.7B", self_hosted=True),
        Candidate("parakeet-tdt", "NVIDIA Parakeet TDT 0.6B", self_hosted=True),
        Candidate("deepgram-nova-3", "Deepgram Nova-3", self_hosted=False),
    )
}

_factories: dict[str, Callable[[], TranscriptionAdapter]] = {}


class AiNotPermitted(Exception):
    pass


def register(key: str, factory: Callable[[], TranscriptionAdapter]) -> None:
    if key not in CANDIDATES:
        raise ValueError(f"{key} is not one of the benchmark candidates")
    _factories[key] = factory


def check_permitted(order: Order, model_key: str) -> None:
    """Raise unless this order may be sent to this model. AI OFF means no AI call of any kind."""
    if not order.ai_authorized:
        raise AiNotPermitted(f"AI is OFF for order {order.reference}")
    candidate = CANDIDATES.get(model_key)
    if candidate is None:
        raise AiNotPermitted(f"Unknown model {model_key}")
    # External APIs only with explicit client authorisation and a passed provider review.
    if not candidate.self_hosted and not order.external_ai_authorized:
        raise AiNotPermitted(f"{candidate.label} is an external provider and order {order.reference} only allows self-hosted models")


def installed_keys() -> set[str]:
    return set(_factories)


def adapter_for(order: Order, model_key: str | None = None) -> TranscriptionAdapter:
    key = model_key or get_settings().ai_default_model
    if not key:
        raise AiNotPermitted("No transcription model has been selected yet")
    check_permitted(order, key)
    factory = _factories.get(key)
    if factory is None:
        raise AiNotPermitted(f"{CANDIDATES[key].label} has no adapter installed")
    return factory()


def _register_installed() -> None:
    from app.ai.providers import assemblyai, deepgram, self_hosted

    register("assemblyai-universal", assemblyai.AssemblyAIAdapter)
    # Offered to workers only once configured. The OpenAI candidate has no adapter: its diarizing model is
    # scheduled to shut down on 2027-02-26.
    settings = get_settings()
    if settings.deepgram_api_key:
        register("deepgram-nova-3", deepgram.DeepgramAdapter)
    if settings.self_hosted_asr_url:
        for key in ("qwen3-asr", "parakeet-tdt"):
            register(key, partial(self_hosted.SelfHostedAdapter, key))


_register_installed()
