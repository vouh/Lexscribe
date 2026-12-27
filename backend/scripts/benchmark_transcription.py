"""Compare the installed transcription models on audio with a known-correct transcript.

Usage: python scripts/benchmark_transcription.py samples.json [model-key ...]
samples.json: [{"audio": "path/to/file.wav", "reference": "correct words"}]
Use synthetic or licensed audio only: external models receive these files.
"""

import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.adapters.transcription import CANDIDATES, _factories


def normalise(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower())


def word_errors(reference: list[str], heard: list[str]) -> int:
    """Edit distance in words."""
    row = list(range(len(heard) + 1))
    for i, expected in enumerate(reference, 1):
        previous, row[0] = row[0], i
        for j, word in enumerate(heard, 1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (expected != word))
    return row[-1]


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    manifest = Path(sys.argv[1]).resolve()
    samples = json.loads(manifest.read_text(encoding="utf-8"))
    print(f"{'model':<24}{'word error rate':>18}{'seconds':>10}")
    for key in sys.argv[2:] or [k for k in CANDIDATES if k in _factories]:
        errors = total = 0
        started = time.monotonic()
        try:
            adapter = _factories[key]()
            for sample in samples:
                result = adapter.transcribe(str((manifest.parent / sample["audio"]).resolve()))
                reference = normalise(sample["reference"])
                errors += word_errors(reference, normalise(" ".join(s.text for s in result.segments)))
                total += len(reference)
        except Exception as exc:  # noqa: BLE001 — one failing model must not stop the comparison
            print(f"{key:<24}  not measured: {exc!r}")
            continue
        print(f"{key:<24}{errors / max(total, 1):>17.1%}{time.monotonic() - started:>10.1f}")


if __name__ == "__main__":
    main()
