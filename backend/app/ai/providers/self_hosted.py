"""Open-weight models on our own GPU service (Qwen3-ASR, Parakeet TDT).

Contract: POST {SELF_HOSTED_ASR_URL}/transcribe
  JSON {"model": "<candidate key>", "audio_url": "..."}, or a multipart `file` plus `model` for local audio.
  Answer {"words": [{"start_ms", "end_ms", "speaker", "text", "confidence"}]}
"""

from pathlib import Path

import httpx

from app.ai.providers.deepgram import _as_segments
from app.core.adapters.transcription import DraftResult, DraftWord
from app.core.config import get_settings


class SelfHostedAdapter:
    self_hosted = True

    def __init__(self, name: str) -> None:
        self.name = name
        settings = get_settings()
        if not settings.self_hosted_asr_url:
            raise RuntimeError("SELF_HOSTED_ASR_URL is not set")
        self._url = settings.self_hosted_asr_url.rstrip("/") + "/transcribe"
        self._headers = (
            {"Authorization": f"Bearer {settings.self_hosted_asr_token}"} if settings.self_hosted_asr_token else {}
        )

    def transcribe(self, media_url: str, *, speakers_expected: int | None = None) -> DraftResult:
        if media_url.startswith(("http://", "https://")):
            source = {"json": {"model": self.name, "audio_url": media_url}}
        else:
            path = Path(media_url)
            source = {"data": {"model": self.name}, "files": {"file": (path.name, path.read_bytes())}}
        response = httpx.post(
            self._url, headers=self._headers, timeout=httpx.Timeout(1800, connect=20), **source
        )
        if response.is_error:
            raise RuntimeError(f"{self.name} failed ({response.status_code}): {response.text[:300]}")
        words = [
            DraftWord(int(w["start_ms"]), int(w["end_ms"]), w.get("speaker"), w["text"], w.get("confidence"))
            for w in response.json()["words"]
            if w["text"].strip()
        ]
        return DraftResult(model=self.name, segments=_as_segments(words), words=words or None)
