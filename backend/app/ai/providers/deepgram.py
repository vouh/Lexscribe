"""Deepgram Nova-3 adapter (external API, pre-recorded audio)."""

from pathlib import Path

import httpx

from app.ai.providers.assemblyai import _segments_from_words
from app.core.adapters.transcription import DraftResult, DraftWord
from app.core.config import get_settings


class DeepgramAdapter:
    name = "deepgram-nova-3"
    self_hosted = False

    def __init__(self) -> None:
        self._key = get_settings().deepgram_api_key
        if not self._key:
            raise RuntimeError("DEEPGRAM_API_KEY is not set")

    def transcribe(self, media_url: str, *, speakers_expected: int | None = None) -> DraftResult:
        source = (
            {"json": {"url": media_url}}
            if media_url.startswith(("http://", "https://"))
            else {"content": Path(media_url).read_bytes()}
        )
        response = httpx.post(
            "https://api.deepgram.com/v1/listen",
            params={"model": "nova-3", "smart_format": "true", "diarize_model": "latest"},
            headers={"Authorization": f"Token {self._key}"},
            timeout=httpx.Timeout(900, connect=20),
            **source,
        )
        if response.is_error:
            raise RuntimeError(f"Deepgram failed ({response.status_code}): {response.text[:300]}")
        channels = response.json()["results"]["channels"]
        words = [
            DraftWord(
                start_ms=round(w["start"] * 1000),
                end_ms=round(w["end"] * 1000),
                speaker_label=f"S{int(w['speaker']) + 1}" if w.get("speaker") is not None else None,
                text=w.get("punctuated_word") or w["word"],
                confidence=w.get("confidence"),
            )
            for w in (channels[0]["alternatives"][0]["words"] if channels else [])
        ]
        return DraftResult(model=self.name, segments=_as_segments(words), words=words or None)


def _as_segments(words: list[DraftWord]):
    """Reuse the shared word grouping, which reads provider-style attribute names."""
    from types import SimpleNamespace

    return _segments_from_words(
        [
            SimpleNamespace(text=w.text, start=w.start_ms, end=w.end_ms, speaker=w.speaker_label, confidence=w.confidence)
            for w in words
        ]
    )
