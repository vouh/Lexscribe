"""Build a worker-facing formatted transcript preview (HTML + plain pages)."""

from __future__ import annotations

from collections.abc import Sequence
from html import escape
from typing import Any

from app.rules.loader import format_profile
from app.validation.format_lint import _wrap


def _legacy_preview(
    *,
    transcript_type: str,
    verbatim_mode: str,
    matter_name: str | None,
    reference: str,
    segments: Sequence[Any],
    speaker_name: dict[Any, str],
    include_timestamps: bool = True,
) -> dict[str, Any]:
    profile = format_profile(transcript_type, verbatim_mode=verbatim_mode)
    width = int(profile["chars_per_line_max"])
    lines_per_page = int(profile["lines_per_page"])
    rendered: list[tuple[str, int | None, str | None]] = []  # text, start_ms, speaker

    for seg in segments:
        text = (getattr(seg, "text", None) or "").strip()
        if not text:
            continue
        sp_id = getattr(seg, "speaker_id", None)
        label = speaker_name.get(sp_id) if sp_id else None
        start_ms = getattr(seg, "start_ms", None)
        prefix = ""
        if include_timestamps and start_ms is not None:
            prefix += f"[{_fmt_ms(int(start_ms))}] "
        if label:
            prefix += f"{label}: "
        for line in _wrap(prefix + text, width):
            rendered.append((line, int(start_ms) if start_ms is not None else None, label))

    pages: list[list[str]] = []
    chunk: list[str] = []
    for line, _, _ in rendered:
        chunk.append(line)
        if len(chunk) >= lines_per_page:
            pages.append(chunk)
            chunk = []
    if chunk:
        pages.append(chunk)
    if not pages:
        pages = [[""]]

    html_pages: list[str] = []
    for p_i, page in enumerate(pages, start=1):
        rows = []
        for n in range(1, lines_per_page + 1):
            content = page[n - 1] if n <= len(page) else ""
            rows.append(
                f'<div class="line"><span class="ln">{n}</span><span class="tx">{escape(content)}</span></div>'
            )
        html_pages.append(
            "<section class='page'>"
            f"<header>{escape(reference)} · {escape(matter_name or profile['label'])} · p.{p_i}</header>"
            f"{''.join(rows)}"
            "</section>"
        )

    style = """
    <style>
      body{font-family:Consolas,"Courier New",monospace;background:#eef1f6;color:#111827;margin:0;padding:.75rem}
      .page{background:#fff;border:1px solid #cbd5e1;width:8.5in;max-width:100%;margin:0 auto .85rem;padding:.45in .55in;box-shadow:0 1px 3px rgba(0,0,0,.12)}
      header{font-size:11px;margin-bottom:.4rem;color:#334155;font-weight:600}
      .line{display:grid;grid-template-columns:2rem 1fr;gap:.4rem;line-height:1.45;font-size:12px}
      .ln{color:#64748b;text-align:right}
      .tx{white-space:pre-wrap;color:#0f172a}
    </style>
    """
    html = f"<!doctype html><html><head><meta charset='utf-8'><title>{escape(reference)} preview</title>{style}</head><body>{''.join(html_pages)}</body></html>"
    return {
        "format": profile,
        "include_timestamps": include_timestamps,
        "page_count": len(pages),
        "lines_per_page": lines_per_page,
        "pages": pages,
        "html": html,
    }


def build_preview(*, order, segments, speaker_name, glossary=(), include_timestamps=None, **_):
    from app.documents.layout import layout_html, paginate

    layout = paginate(order, segments, speaker_name, glossary, timestamps=include_timestamps)
    return {
        "format": layout["template"],
        "include_timestamps": layout["template"]["timestamp_mode"] != "off" if include_timestamps is None else include_timestamps,
        "page_count": len(layout["pages"]),
        "lines_per_page": layout["lines_per_page"],
        "pages": layout["pages"],
        "sensitive_index": layout["sensitive_index"],
        "html": layout_html(layout, order.reference),
    }


def build_redacted_text(
    *,
    segments: Sequence[Any],
    speaker_name: dict[Any, str],
    include_timestamps: bool = False,
) -> str:
    """Mask {{SENS:TYPE}}… content as [REDACTED:TYPE] for derived copy preview."""
    import re

    span_re = re.compile(r"\{\{SENS:([A-Z_]+)\}\}([\s\S]*?)\{\{/SENS\}\}")
    tag_re = re.compile(r"\{\{SENS:([A-Z_]+)\}\}(\S*)")

    lines: list[str] = []
    for seg in segments:
        text = getattr(seg, "text", "") or ""
        sp_id = getattr(seg, "speaker_id", None)
        label = speaker_name.get(sp_id) if sp_id else None
        from app.documents.layout import mask_value
        redacted = span_re.sub(lambda m: mask_value(m.group(2)), text)
        redacted = tag_re.sub(lambda m: mask_value(m.group(2)), redacted)
        # Also strip leftover closing-style noise if workers used paired tags later.
        redacted = re.sub(r"\{\{/SENS\}\}", "", redacted)
        prefix = ""
        if include_timestamps:
            prefix += f"[{_fmt_ms(int(getattr(seg, 'start_ms', 0) or 0))}] "
        if label:
            prefix += f"{label}: "
        lines.append(prefix + redacted)
    return "\n\n".join(lines)


def _fmt_ms(ms: int) -> str:
    total = max(0, ms // 1000)
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h:02d}:{m:02d}:{s:02d}"
