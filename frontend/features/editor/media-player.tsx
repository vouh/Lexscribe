"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { FastForward, Pause, Play, Rewind } from "lucide-react";
import { resolveMediaUrl } from "@/lib/api/client";
import type { Media } from "@/lib/api/worker-types";
import { formatMs } from "./time";

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const SKIP_MS = 3000;

export type PlayerHandle = {
  toggle: () => void;
  pause: () => void;
  skip: (ms: number) => void;
  seek: (ms: number) => void;
  changeSpeed: (direction: 1 | -1) => void;
  currentMs: () => number;
};

/** HTML5 audio/video player over a short-lived media URL. Reports position for segment sync. */
export const MediaPlayer = forwardRef<
  PlayerHandle,
  { media: Media; onTime: (ms: number) => void; title?: string; children?: ReactNode; onRefresh?: () => Promise<void> }
>(function MediaPlayer({ media: bundle, onTime, title, children, onRefresh }, ref) {
    const [recordingIndex, setRecordingIndex] = useState(0);
    const pendingSeek = useRef<number | null>(null);
    const recording = bundle.recordings?.[recordingIndex];
    const media = recording ? { ...recording, reason: bundle.reason } : bundle;
    const offset = recording?.offset_ms ?? 0;
    const el = useRef<HTMLMediaElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const [pos, setPos] = useState(0);
    const [duration, setDuration] = useState((media.duration_seconds ?? 0) * 1000);
    const [loadError, setLoadError] = useState(false);
    const src = useMemo(() => resolveMediaUrl(media.url), [media.url]);
    const isVideo = media.mime_type?.startsWith("video/") ?? false;

    useEffect(() => {
      setLoadError(false);
      setPlaying(false);
      setPos(0);
      setDuration((media.duration_seconds ?? 0) * 1000);
      onTime(offset);
    }, [src, media.duration_seconds]);

    useEffect(() => {
      if (el.current) el.current.playbackRate = speed;
    }, [speed]);

    async function togglePlay() {
      const v = el.current;
      if (!v || !src) return;
      try {
        if (v.paused) {
          if (v.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
            setLoadError(true);
            return;
          }
          await v.play();
        } else {
          v.pause();
        }
      } catch {
        setLoadError(true);
      }
    }

    function seekGlobal(ms: number) {
      const target = bundle.recordings?.findIndex((r, i, all) =>
        ms >= r.offset_ms && (i === all.length - 1 || ms < all[i + 1].offset_ms)) ?? -1;
      if (target >= 0 && target !== recordingIndex) {
        pendingSeek.current = Math.max(0, ms - (bundle.recordings?.[target].offset_ms ?? 0));
        setRecordingIndex(target);
      } else if (el.current) {
        el.current.currentTime = Math.max(0, ms - offset) / 1000;
      }
    }

    useImperativeHandle(ref, () => ({
      toggle: () => {
        void togglePlay();
      },
      pause: () => {
        el.current?.pause();
      },
      skip: (ms) => {
        seekGlobal(offset + (el.current?.currentTime ?? 0) * 1000 + ms);
      },
      seek: (ms) => {
        seekGlobal(ms);
      },
      changeSpeed: (direction) =>
        setSpeed((s) => {
          const i = SPEEDS.indexOf(s as (typeof SPEEDS)[number]);
          return SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i + direction))];
        }),
      currentMs: () => offset + Math.round((el.current?.currentTime ?? 0) * 1000),
    }));

    function bindMedia(node: HTMLMediaElement | null) {
      el.current = node;
    }

    function onMeta(e: React.SyntheticEvent<HTMLMediaElement>) {
      setDuration(e.currentTarget.duration * 1000);
      if (pendingSeek.current !== null) {
        e.currentTarget.currentTime = pendingSeek.current / 1000;
        pendingSeek.current = null;
      }
      e.currentTarget.playbackRate = speed;
    }

    function onTick(e: React.SyntheticEvent<HTMLMediaElement>) {
      const ms = Math.round(e.currentTarget.currentTime * 1000);
      setPos(ms);
      onTime(offset + ms);
    }

    const unavailable = !media.available || !src;

    return (
      <section className="rounded-card border-2 border-navy/10 bg-surface px-5 py-5 shadow-sm sm:px-7 sm:py-6">
        {title && <h2 className="mb-4 font-display text-lg font-semibold text-navy">{title}</h2>}
        {(bundle.recordings?.length ?? 0) > 1 && <label className="mb-3 block text-sm text-navy">Recording
          <select className="ml-2 rounded-btn border border-line bg-surface p-2" value={recordingIndex}
            onChange={e => { pendingSeek.current = 0; setRecordingIndex(Number(e.target.value)); }}>
            {bundle.recordings?.map((r,i) => <option key={r.id} value={i}>Recording {i+1} · starts {formatMs(r.offset_ms)}</option>)}
          </select>
        </label>}
        {unavailable ? (
          <p className="mb-4 text-sm text-navy-soft">
            <strong className="text-navy">Recording unavailable.</strong> {media.reason ?? ""} You can still review the
            text; playback verification is required before submitting.
          </p>
        ) : (
          <>
            {isVideo ? (
              <video
                ref={bindMedia}
                src={src}
                preload="metadata"
                className="mb-4 max-h-72 w-full rounded-btn bg-black"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onError={() => setLoadError(true)}
                onLoadedMetadata={onMeta}
                onTimeUpdate={onTick}
              />
            ) : (
              <audio
                ref={bindMedia}
                src={src}
                preload="metadata"
                className="sr-only"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onError={() => setLoadError(true)}
                onLoadedMetadata={onMeta}
                onTimeUpdate={onTick}
              />
            )}

            <div className="flex w-full flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void togglePlay()}
                aria-label={playing ? "Pause" : "Play"}
                className="grid size-14 shrink-0 place-items-center rounded-pill bg-coral text-white shadow-sm hover:opacity-90"
              >
                {playing ? <Pause className="size-6 fill-current" /> : <Play className="size-6 fill-current" />}
              </button>
              <button
                type="button"
                aria-label="Rewind 3 seconds"
                className="text-navy hover:text-violet"
                onClick={() => el.current && (el.current.currentTime = Math.max(0, el.current.currentTime - SKIP_MS / 1000))}
              >
                <Rewind className="size-5" />
              </button>
              <button
                type="button"
                aria-label="Forward 3 seconds"
                className="text-navy hover:text-violet"
                onClick={() => el.current && (el.current.currentTime += SKIP_MS / 1000)}
              >
                <FastForward className="size-5" />
              </button>
              <input
                type="range"
                aria-label="Seek"
                min={0}
                max={duration || 0}
                value={pos}
                onChange={(e) => el.current && (el.current.currentTime = Number(e.target.value) / 1000)}
                aria-valuetext={`${formatMs(pos)} of ${formatMs(duration)}`}
                className="min-w-[12rem] flex-1 accent-amber"
              />
              <span className="shrink-0 font-mono text-sm font-medium text-navy">
                {formatMs(pos)} / {formatMs(duration)}
              </span>
              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="rounded-btn border border-line bg-surface px-2 py-1.5 text-sm text-navy"
              >
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {children && <div className="mt-4 border-t border-line-neutral pt-4">{children}</div>}
        {loadError && onRefresh && <button type="button" className="mt-3 text-sm font-semibold text-violet"
          onClick={() => void onRefresh().catch(() => setLoadError(true))}>Reload recording link</button>}
      </section>
    );
  },
);
