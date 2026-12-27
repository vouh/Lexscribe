"""Re-transcribe LS-DEMO-* seed tasks with AssemblyAI Universal-3.5 Pro.

Requires:
  - backend/.env.local with ASSEMBLYAI_API_KEY (+ AI_DEFAULT_MODEL=assemblyai-universal)
  - pip install -e ".[ai]"
  - fixtures/audio/*.wav from seed_demo_audio_tasks.py

Usage (from backend/):
  .\\.venv\\Scripts\\python.exe scripts\\run_assemblyai_demos.py
"""

from __future__ import annotations

import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402

from app.ai.pipeline import media_source, run_job  # noqa: E402
from app.core.adapters.transcription import check_permitted  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.models import MediaFile, Order, TranscriptionJob  # noqa: E402
from app.models.enums import JobStatus, MediaKind  # noqa: E402
from app.repositories.session import get_sessionmaker  # noqa: E402


def main() -> None:
    get_settings.cache_clear()
    s = get_settings()
    if not s.assemblyai_api_key:
        raise SystemExit("ASSEMBLYAI_API_KEY missing — put it in backend/.env.local")
    model = s.ai_default_model or "assemblyai-universal"
    print(f"Using model={model}")

    with get_sessionmaker()() as db:
        orders = list(db.scalars(select(Order).where(Order.reference.like("LS-DEMO-%")).order_by(Order.reference)))
        if not orders:
            raise SystemExit("No LS-DEMO-* orders. Run scripts/seed_demo_audio_tasks.py first.")

        for order in orders:
            # External API (AssemblyAI) requires this flag (Tech Stack §1.1).
            order.ai_authorized = True
            order.external_ai_authorized = True
            media = db.scalar(
                select(MediaFile)
                .where(MediaFile.order_id == order.id, MediaFile.kind == MediaKind.ORIGINAL)
                .order_by(MediaFile.version.desc())
            )
            if media is None:
                print(f"  skip {order.reference}: no media")
                continue
            try:
                source = media_source(media)
            except Exception as exc:
                print(f"  skip {order.reference}: {exc}")
                continue

            check_permitted(order, model)
            job = TranscriptionJob(
                id=uuid.uuid4(),
                order_id=order.id,
                media_file_id=media.id,
                model_used=model,
                status=JobStatus.QUEUED,
            )
            db.add(job)
            db.commit()
            print(f"  {order.reference}: transcribing {Path(source).name} …")
            started = time.monotonic()
            try:
                run_job(db, job.id, replace_stub=True)
                db.refresh(job)
                print(f"    done in {time.monotonic() - started:.1f}s  status={job.status}  ms={job.processing_ms}")
            except Exception as exc:
                print(f"    FAILED: {exc}")

    print()
    print("Open Worker → Tasks → a demo → Open transcript editor to review the AssemblyAI draft.")


if __name__ == "__main__":
    main()
