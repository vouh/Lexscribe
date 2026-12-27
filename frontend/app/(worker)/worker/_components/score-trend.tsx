"use client";

import { useState } from "react";

export type ScorePoint = { id: string; date: string; score: number };

const HEIGHT = 168;

/** Scores in date order. Every point is also listed in the reviews below the charts. */
export function ScoreTrend({ points }: { points: ScorePoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const low = Math.max(0, Math.min(50, Math.floor(Math.min(...points.map((p) => p.score), 100) / 10) * 10));
  const ticks = [100, (100 + low) / 2, low];
  const x = (i: number) => (points.length === 1 ? 50 : (i / (points.length - 1)) * 100);
  const y = (score: number) => ((100 - score) / (100 - low)) * 100;
  const last = points.length - 1;
  const shown = active === null ? null : points[active];

  return (
    <div className="flex gap-3">
      <div aria-hidden className="relative w-6 shrink-0 text-right text-xs text-muted tabular-nums" style={{ height: HEIGHT }}>
        {ticks.map((tick) => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>{tick}</span>)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative mr-10 ml-3" style={{ height: HEIGHT }} onPointerLeave={() => setActive(null)}>
          {ticks.map((tick) => <span key={tick} aria-hidden className="absolute -right-10 -left-3 h-px bg-line-neutral" style={{ top: `${y(tick)}%` }} />)}
          {points.length > 1 && (
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible text-violet">
              <polyline points={points.map((p, i) => `${x(i)},${y(p.score)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
          {shown && <span aria-hidden className="absolute top-0 bottom-0 w-px bg-muted/50" style={{ left: `${x(active!)}%` }} />}
          <ul aria-label="Scores, oldest first">
            {points.map((p, i) => (
              <li key={p.id}>
                <button type="button" aria-label={`${p.date}: ${p.score} out of 100`} onPointerEnter={() => setActive(i)} onClick={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                  className="absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full" style={{ left: `${x(i)}%`, top: `${y(p.score)}%` }}>
                  <span aria-hidden className={`rounded-full bg-violet ring-2 ring-surface ${active === i ? "size-3.5" : "size-2.5"}`} />
                </button>
              </li>
            ))}
          </ul>
          <span aria-hidden className="absolute -translate-y-1/2 pl-3 text-sm font-semibold text-navy" style={{ left: `${x(last)}%`, top: `${y(points[last].score)}%` }}>{points[last].score}</span>
          {shown && (
            <div aria-hidden className="pointer-events-none absolute z-10 rounded-btn border border-line bg-surface px-3 py-2 text-xs whitespace-nowrap text-muted shadow-pop"
              style={{ left: `${x(active!)}%`, top: `${y(shown.score)}%`, transform: `translate(${x(active!) > 60 ? "-100%" : x(active!) < 40 ? "0" : "-50%"}, ${y(shown.score) > 45 ? "calc(-100% - 14px)" : "14px"})` }}>
              <strong className="block text-sm text-navy">{shown.score} / 100</strong>{shown.date}
            </div>
          )}
        </div>
        <div aria-hidden className={`mt-3 mr-10 ml-3 flex text-xs text-muted ${points.length === 1 ? "justify-center" : "justify-between"}`}>
          <span>{points[0].date}</span>{points.length > 1 && <span>{points[last].date}</span>}
        </div>
      </div>
    </div>
  );
}
