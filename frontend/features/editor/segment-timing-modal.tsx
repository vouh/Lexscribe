"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import { resolveMediaUrl } from "@/lib/api/client";
import type { Media } from "@/lib/api/worker-types";
import { Button } from "@/components/ui/primitives";
import { SPEEDS } from "./media-player";
import { formatMs, parseMs } from "./time";

type Props = {
  open: boolean;
  onClose: () => void;
  media: Media;
  startMs: number;
  endMs: number;
  editable: boolean;
  segmentLabel: string;
  onSave: (startMs: number, endMs: number) => void;
  onPauseMain?: () => void;
};

type DragKind = "start" | "end" | "playhead";

/** Segment timing: drag handles ↔ typed times stay in sync; compact time fields. */
export function SegmentTimingModal({
  open,
  onClose,
  media,
  startMs,
  endMs,
  editable,
  segmentLabel,
  onSave,
  onPauseMain,
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragKind = useRef<DragKind | null>(null);
  const startRef = useRef(startMs);
  const endRef = useRef(Math.max(endMs, startMs));
  const durationRef = useRef(Math.max((media.duration_seconds ?? 0) * 1000, endMs, 1000));
  const readyRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pos, setPos] = useState(startMs);
  const [duration, setDuration] = useState(Math.max((media.duration_seconds ?? 0) * 1000, endMs, 1000));
  const [start, setStart] = useState(startMs);
  const [end, setEnd] = useState(Math.max(endMs, startMs));
  const [startText, setStartText] = useState(formatMs(startMs));
  const [endText, setEndText] = useState(formatMs(Math.max(endMs, startMs)));
  const [timeError, setTimeError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const src = useMemo(() => resolveMediaUrl(media.url), [media.url]);
  const available = media.available && !!src;

  const clamp = useCallback((ms: number) => Math.max(0, Math.min(ms, durationRef.current || 0)), []);

  const seekAudio = useCallback(
    (ms: number) => {
      const next = clamp(ms);
      setPos(next);
      const el = audioRef.current;
      if (el && readyRef.current) el.currentTime = next / 1000;
    },
    [clamp],
  );

  /** Drag or typed value → update start handle + text field together. */
  const setStartMs = useCallback(
    (ms: number, seek = true) => {
      const next = Math.min(clamp(ms), endRef.current);
      startRef.current = next;
      setStart(next);
      setStartText(formatMs(next));
      setTimeError(null);
      if (seek) seekAudio(next);
    },
    [clamp, seekAudio],
  );

  /** Drag or typed value → update end handle + text field together. */
  const setEndMs = useCallback(
    (ms: number, seek = true) => {
      const next = Math.max(clamp(ms), startRef.current);
      endRef.current = next;
      setEnd(next);
      setEndText(formatMs(next));
      setTimeError(null);
      if (seek) seekAudio(next);
    },
    [clamp, seekAudio],
  );

  const msFromClientX = useCallback((clientX: number) => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
    return Math.round(ratio * (durationRef.current || 0));
  }, []);

  const onDragMove = useCallback(
    (clientX: number) => {
      const kind = dragKind.current;
      if (!kind) return;
      const ms = msFromClientX(clientX);
      if (kind === "start") setStartMs(ms);
      else if (kind === "end") setEndMs(ms);
      else seekAudio(ms);
    },
    [msFromClientX, setStartMs, setEndMs, seekAudio],
  );

  function beginDrag(kind: DragKind, e: React.PointerEvent) {
    if (kind !== "playhead" && !editable) return;
    e.preventDefault();
    e.stopPropagation();
    dragKind.current = kind;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onDragMove(e.clientX);
  }

  function onHandlePointerMove(e: React.PointerEvent) {
    if (!dragKind.current) return;
    onDragMove(e.clientX);
  }

  function endDrag(e: React.PointerEvent) {
    if (dragKind.current) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    }
    dragKind.current = null;
  }

  useEffect(() => {
    if (!open) {
      audioRef.current?.pause();
      return;
    }
    onPauseMain?.();
    const safeEnd = Math.max(endMs, startMs);
    startRef.current = startMs;
    endRef.current = safeEnd;
    setStart(startMs);
    setEnd(safeEnd);
    setStartText(formatMs(startMs));
    setEndText(formatMs(safeEnd));
    setPos(startMs);
    setPlaying(false);
    setTimeError(null);
    setLoadError(null);
    setReady(false);
    readyRef.current = false;
    const dur = Math.max((media.duration_seconds ?? 0) * 1000, safeEnd, 1000);
    setDuration(dur);
    durationRef.current = dur;
  }, [open, startMs, endMs, media.duration_seconds, onPauseMain]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (!open || !src) return;
    audioRef.current?.load();
  }, [open, src]);

  if (!open) return null;

  const startPct = duration > 0 ? (start / duration) * 100 : 0;
  const endPct = duration > 0 ? (end / duration) * 100 : 0;
  const posPct = duration > 0 ? (pos / duration) * 100 : 0;

  async function togglePlay() {
    const el = audioRef.current;
    if (!el || !src) {
      setLoadError("Audio is not ready yet.");
      return;
    }
    try {
      if (el.paused) {
        onPauseMain?.();
        if (!ready) {
          await el.play();
          el.pause();
        }
        if (el.currentTime * 1000 < start || el.currentTime * 1000 >= end) {
          el.currentTime = start / 1000;
          setPos(start);
        }
        el.playbackRate = speed;
        await el.play();
        setPlaying(true);
        setLoadError(null);
      } else {
        el.pause();
        setPlaying(false);
      }
    } catch (err) {
      setPlaying(false);
      setLoadError(err instanceof Error ? err.message : "Could not play this recording.");
    }
  }

  function onTick() {
    const el = audioRef.current;
    if (!el) return;
    const ms = Math.round(el.currentTime * 1000);
    setPos(ms);
    if (ms >= endRef.current) {
      el.pause();
      el.currentTime = startRef.current / 1000;
      setPos(startRef.current);
      setPlaying(false);
    }
  }

  function onMeta() {
    const el = audioRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : durationRef.current;
    const nextDur = Math.max(dur, endRef.current, startRef.current, 1000);
    durationRef.current = nextDur;
    setDuration(nextDur);
    setReady(true);
    readyRef.current = true;
    el.currentTime = startRef.current / 1000;
    setPos(startRef.current);
  }

  /** Typing updates the handle as soon as the time string is valid. */
  function onStartTyped(value: string) {
    setStartText(value);
    const ms = parseMs(value);
    if (ms !== null) setStartMs(ms, true);
  }

  function onEndTyped(value: string) {
    setEndText(value);
    const ms = parseMs(value);
    if (ms !== null) setEndMs(ms, true);
  }

  function save() {
    const parsedStart = parseMs(startText);
    const parsedEnd = parseMs(endText);
    const nextStart = parsedStart ?? start;
    const nextEnd = parsedEnd ?? end;
    if (parsedStart === null && startText.trim() !== formatMs(start)) {
      setTimeError("Start time must be hh:mm:ss (or mm:ss).");
      return;
    }
    if (parsedEnd === null && endText.trim() !== formatMs(end)) {
      setTimeError("End time must be hh:mm:ss (or mm:ss).");
      return;
    }
    if (nextEnd < nextStart) {
      setTimeError("End must be at or after start.");
      return;
    }
    setTimeError(null);
    onSave(nextStart, nextEnd);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-[110] grid place-items-center bg-navy/55 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="seg-timing-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-card border border-line bg-surface shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line-neutral px-5 py-4">
          <div>
            <h2 id="seg-timing-title" className="font-display text-xl font-semibold text-navy">
              Segment timing
            </h2>
            <p className="mt-1 text-sm text-muted">
              {segmentLabel} · drag handles or type times — they stay in sync
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-full p-2 text-muted hover:bg-cream hover:text-navy"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {available ? (
            <div className="space-y-4 rounded-2xl bg-[#075E54] p-4 text-white shadow-md">
              <div className="flex items-center gap-4 rounded-2xl bg-[#128C7E] px-4 py-4">
                <button
                  type="button"
                  onClick={() => void togglePlay()}
                  aria-label={playing ? "Pause clip" : "Play clip"}
                  className="grid size-14 shrink-0 place-items-center rounded-full bg-white text-[#075E54] shadow hover:bg-cream"
                >
                  {playing ? <Pause className="size-7 fill-current" /> : <Play className="size-7 fill-current pl-0.5" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex h-10 items-end gap-[3px] opacity-90" aria-hidden>
                    {Array.from({ length: 48 }, (_, i) => {
                      const h = 30 + ((i * 37) % 70);
                      const active = i / 48 >= startPct / 100 && i / 48 <= endPct / 100;
                      return (
                        <span
                          key={i}
                          className={`w-1 rounded-full ${active ? "bg-white" : "bg-white/30"}`}
                          style={{ height: `${h}%` }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between font-mono text-xs tabular-nums text-white/90">
                    <span>{formatMs(pos)}</span>
                    <span>
                      clip {formatMs(start)} – {formatMs(end)}
                    </span>
                    <span>{formatMs(duration)}</span>
                  </div>
                </div>
                <select
                  aria-label="Playback speed"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="rounded-btn border-0 bg-white/15 px-2 py-2 text-sm text-white"
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s} className="text-navy">
                      {s}×
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/80">
                  Select start and end
                </p>
                <div
                  ref={trackRef}
                  className="relative h-14 touch-none select-none rounded-xl bg-black/25 px-1"
                  onPointerDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    seekAudio(msFromClientX(e.clientX));
                  }}
                >
                  <div className="pointer-events-none absolute inset-x-3 top-1/2 h-2 -translate-y-1/2 rounded-full bg-white/25" />
                  <div
                    className="pointer-events-none absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-[#25D366]"
                    style={{
                      left: `${startPct}%`,
                      width: `${Math.max(0, endPct - startPct)}%`,
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Playhead"
                    className="absolute top-1/2 z-20 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-amber shadow"
                    style={{ left: `${posPct}%` }}
                    onPointerDown={(e) => beginDrag("playhead", e)}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  />
                  <button
                    type="button"
                    disabled={!editable}
                    aria-label="Start handle"
                    className="absolute top-1/2 z-30 flex h-12 w-8 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center disabled:opacity-50"
                    style={{ left: `${startPct}%` }}
                    onPointerDown={(e) => beginDrag("start", e)}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <span className="pointer-events-none h-10 w-3 rounded-full bg-white shadow-md ring-2 ring-[#25D366]" />
                  </button>
                  <button
                    type="button"
                    disabled={!editable}
                    aria-label="End handle"
                    className="absolute top-1/2 z-30 flex h-12 w-8 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center disabled:opacity-50"
                    style={{ left: `${endPct}%` }}
                    onPointerDown={(e) => beginDrag("end", e)}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <span className="pointer-events-none h-10 w-3 rounded-full bg-white shadow-md ring-2 ring-[#25D366]" />
                  </button>
                </div>
                <div className="mt-2 flex justify-between font-mono text-xs text-white/90">
                  <span>Start {formatMs(start)}</span>
                  <span>End {formatMs(end)}</span>
                </div>
              </div>

              <audio
                ref={audioRef}
                src={src ?? undefined}
                preload="auto"
                playsInline
                className="sr-only"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onLoadedMetadata={onMeta}
                onCanPlay={() => {
                  setReady(true);
                  readyRef.current = true;
                }}
                onTimeUpdate={onTick}
                onError={() => setLoadError("Could not load this recording. Check the media URL or refresh the page.")}
              />
            </div>
          ) : (
            <p className="rounded-btn bg-cream px-3 py-2 text-sm text-muted">
              Recording unavailable. You can still type start and end times.
              {media.reason ? ` ${media.reason}` : ""}
            </p>
          )}

          {loadError && (
            <p role="alert" className="text-sm text-error">
              {loadError}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Start</span>
              <input
                value={startText}
                disabled={!editable}
                onChange={(e) => onStartTyped(e.target.value)}
                onBlur={() => setStartText(formatMs(start))}
                placeholder="00:00:00"
                className="mt-1 w-full rounded-btn border border-line bg-surface px-2.5 py-1.5 font-mono text-sm text-navy disabled:opacity-70"
              />
            </label>
            <label className="block text-sm">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">End</span>
              <input
                value={endText}
                disabled={!editable}
                onChange={(e) => onEndTyped(e.target.value)}
                onBlur={() => setEndText(formatMs(end))}
                placeholder="00:00:00"
                className="mt-1 w-full rounded-btn border border-line bg-surface px-2.5 py-1.5 font-mono text-sm text-navy disabled:opacity-70"
              />
            </label>
          </div>

          {timeError && (
            <p role="alert" className="text-sm text-error">
              {timeError}
            </p>
          )}
        </div>

        <div className="flex gap-2 border-t border-line-neutral px-5 py-4">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          {editable ? (
            <Button type="button" className="flex-1" onClick={save}>
              Save times
            </Button>
          ) : (
            <Button type="button" className="flex-1" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
