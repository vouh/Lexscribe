"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { FastForward, Pause, Play, Rewind } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import type { Media } from "@/lib/api/worker-types";
import { formatMs } from "./time";

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const SKIP_MS = 3000;

export type PlayerHandle = {
  toggle: () => void;
  skip: (ms: number) => void;
  seek: (ms: number) => void;
  changeSpeed: (direction: 1 | -1) => void;
  currentMs: () => number;
};

/** HTML5 audio/video player over a short-lived presigned R2 URL. Reports position for segment sync. */
export const MediaPlayer = forwardRef<PlayerHandle, { media: Media; onTime: (ms: number) => void }>(
  function MediaPlayer({ media, onTime }, ref) {
    const el = useRef<HTMLVideoElement>(null);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const [pos, setPos] = useState(0);
    const [duration, setDuration] = useState((media.duration_seconds ?? 0) * 1000);
    const [loadError, setLoadError] = useState(false);
    const isVideo = media.mime_type?.startsWith("video/") ?? false;

    useEffect(() => {
      if (el.current) el.current.playbackRate = speed;
    }, [speed]);

    useImperativeHandle(ref, () => ({
      toggle: () => {
        const v = el.current;
        if (!v) return;
        if (v.paused) void v.play();
        else v.pause();
      },
      skip: (ms) => {
        if (el.current) el.current.currentTime = Math.max(0, el.current.currentTime + ms / 1000);
      },
      seek: (ms) => {
        if (el.current) el.current.currentTime = ms / 1000;
      },
      changeSpeed: (direction) =>
        setSpeed((s) => {
          const i = SPEEDS.indexOf(s as (typeof SPEEDS)[number]);
          return SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i + direction))];
        }),
      currentMs: () => Math.round((el.current?.currentTime ?? 0) * 1000),
    }));

    if (!media.available || !media.url) {
      return (
        <Card className="text-sm text-navy-soft">
          <strong className="text-navy">Recording unavailable.</strong> {media.reason ?? ""} You can still review the text;
          playback verification is required before submitting.
        </Card>
      );
    }

    return (
      <Card className="space-y-3">
        <video
          ref={el}
          src={media.url}
          preload="metadata"
          className={isVideo ? "max-h-64 w-full rounded-btn bg-black" : "hidden"}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setLoadError(true)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration * 1000)}
          onTimeUpdate={(e) => {
            const ms = Math.round(e.currentTarget.currentTime * 1000);
            setPos(ms);
            onTime(ms);
          }}
        />
        {loadError && (
          <p role="alert" className="text-sm text-error">
            The recording link has expired or failed to load. Reload the page for a fresh link.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => (el.current?.paused ? void el.current.play() : el.current?.pause())}
            aria-label={playing ? "Pause" : "Play"}
            className="grid size-12 place-items-center rounded-pill bg-coral text-white hover:opacity-90"
          >
            {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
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
            className="min-w-40 flex-1 accent-amber"
          />
          <span className="font-mono text-sm text-navy">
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
      </Card>
    );
  },
);
