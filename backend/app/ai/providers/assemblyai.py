"""AssemblyAI adapter (external API). Requires the `ai` extra: pip install -e ".[ai]"."""

from __future__ import annotations

from pathlib import Path

from app.core.adapters.transcription import DraftResult, DraftSegment
from app.core.config import get_settings


class AssemblyAIAdapter:
    name = "assemblyai-universal"
    self_hosted = False

    def __init__(self) -> None:
        import assemblyai as aai  # optional dependency, imported only when this model is used

        key = get_settings().assemblyai_api_key
        if not key:
            raise RuntimeError("ASSEMBLYAI_API_KEY is not set (put it in backend/.env.local)")
        aai.settings.api_key = key
        self._aai = aai

    def transcribe(self, media_url: str, *, speakers_expected: int | None = None) -> DraftResult:
        """Transcribe a public URL or a local file path (SDK uploads local files)."""
        aai = self._aai
        source: str | Path = media_url
        if not str(media_url).startswith(("http://", "https://")):
            path = Path(media_url)
            if not path.is_file():
                raise RuntimeError(f"Audio file not found: {path}")
            source = path

        config_kwargs: dict = {
            "speech_models": ["universal-3-5-pro", "universal-2"],
            "speaker_labels": True,
            "language_detection": True,
        }
        if speakers_expected is not None:
            config_kwargs["speakers_expected"] = speakers_expected
        config = aai.TranscriptionConfig(**config_kwargs)

        transcript = aai.Transcriber().transcribe(source, config=config)
        if transcript.status == aai.TranscriptStatus.error:
            raise RuntimeError(f"AssemblyAI failed: {transcript.error}")

        utterances = list(transcript.utterances or [])
        if utterances:
            segments = [
                DraftSegment(
                    start_ms=int(u.start or 0),
                    end_ms=int(u.end or 0),
                    speaker_label=u.speaker or "A",
                    text=(u.text or "").strip(),
                    confidence=float(u.confidence) if u.confidence is not None else None,
                )
                for u in utterances
                if (u.text or "").strip()
            ]
        elif (transcript.text or "").strip():
            # Short clips sometimes return text without diarized utterances.
            segments = [
                DraftSegment(
                    start_ms=0,
                    end_ms=0,
                    speaker_label="A",
                    text=transcript.text.strip(),
                    confidence=None,
                )
            ]
        else:
            segments = []

        return DraftResult(model=self.name, segments=segments)
