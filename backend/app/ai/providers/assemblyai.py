"""AssemblyAI adapter (external API). Requires the `ai` extra: pip install -e ".[ai]"."""

from app.core.adapters.transcription import DraftResult, DraftSegment
from app.core.config import get_settings


class AssemblyAIAdapter:
    name = "assemblyai-universal"
    self_hosted = False

    def __init__(self) -> None:
        import assemblyai as aai  # optional dependency, imported only when this model is used

        key = get_settings().assemblyai_api_key
        if not key:
            raise RuntimeError("ASSEMBLYAI_API_KEY is not set")
        aai.settings.api_key = key
        self._aai = aai

    def transcribe(self, media_url: str, *, speakers_expected: int | None = None) -> DraftResult:
        aai = self._aai
        config = aai.TranscriptionConfig(speaker_labels=True, speakers_expected=speakers_expected)
        transcript = aai.Transcriber().transcribe(media_url, config=config)
        if transcript.status == aai.TranscriptStatus.error:
            raise RuntimeError(f"AssemblyAI failed: {transcript.error}")

        segments = [
            DraftSegment(
                start_ms=u.start,
                end_ms=u.end,
                speaker_label=u.speaker,
                text=u.text,
                confidence=u.confidence,
            )
            for u in transcript.utterances or []
        ]
        return DraftResult(model=self.name, segments=segments)
