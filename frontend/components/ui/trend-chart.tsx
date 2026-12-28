"use client";

import { useState } from "react";

export type TrendSeries = { label: string; /** Text colour class; the line, area and dots follow it. */ tone: string; values: number[] };

/** A round axis top that divides evenly into four steps, so whole counts stay whole. */
function axisTop(max: number) {
  if (max <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 2.5, 3, 4, 5, 10].map((n) => n * size).find((n) => n * 4 >= max && (n >= 10 || Number.isInteger(n))) ?? size * 10;
  return step * 4;
}

/** Line and area graph over time with a scale, a legend for two or more lines, and exact values on hover, tap or focus. */
export function TrendChart({ label, labels, axisLabels = labels, series, format = String, axis = format, height = 220 }: {
  label: string; labels: string[]; /** Shorter names for the scale below; long periods show about six of them. */ axisLabels?: string[]; series: TrendSeries[]; format?: (value: number) => string; axis?: (value: number) => string; height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const top = axisTop(Math.max(0, ...series.flatMap((s) => s.values)));
  const ticks = [4, 3, 2, 1, 0].map((n) => (top / 4) * n);
  const every = Math.ceil(labels.length / 6);
  const busy = labels.length > 16;
  const x = (i: number) => ((i + 0.5) / labels.length) * 100;
  const y = (value: number) => (1 - value / top) * 100;

  return (
    <figure aria-label={label}>
      {series.length > 1 && (
        <figcaption className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
          {series.map((s) => <span key={s.label} className="flex items-center gap-2"><span aria-hidden className={`h-0.5 w-4 rounded bg-current ${s.tone}`} />{s.label}</span>)}
        </figcaption>
      )}
      <div className="grid grid-cols-[auto_1fr] gap-x-3">
        <div aria-hidden className="relative text-right text-xs tabular-nums text-muted" style={{ height }}>
          {/* Sizes the column to its widest number. */}
          <span className="invisible">{axis(top)}</span>
          {ticks.map((tick) => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>{axis(tick)}</span>)}
        </div>
        <div className="relative" style={{ height }} onPointerLeave={() => setActive(null)}>
          {ticks.map((tick) => <span key={tick} aria-hidden className="absolute inset-x-0 h-px bg-line-neutral" style={{ top: `${y(tick)}%` }} />)}
          {active !== null && <span aria-hidden className="absolute inset-y-0 w-px bg-muted/50" style={{ left: `${x(active)}%` }} />}
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {series.map((s) => {
              const line = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
              return (
                <g key={s.label} className={s.tone}>
                  <polygon points={`${x(0)},100 ${line} ${x(labels.length - 1)},100`} fill="currentColor" opacity={0.12} />
                  <polyline points={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </g>
              );
            })}
          </svg>
          {series.map((s) => s.values.map((v, i) => (
            <span key={`${s.label}-${labels[i]}`} aria-hidden className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-2 ring-surface ${s.tone} ${active === i ? "size-3" : busy ? "hidden" : "size-2"}`} style={{ left: `${x(i)}%`, top: `${y(v)}%` }} />
          )))}
          {labels.map((name, i) => (
            <button key={name} type="button" aria-label={`${name}: ${series.map((s) => `${s.label} ${format(s.values[i])}`).join(", ")}`}
              onPointerEnter={() => setActive(i)} onClick={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              className="absolute inset-y-0 cursor-default" style={{ left: `${(i / labels.length) * 100}%`, width: `${100 / labels.length}%` }} />
          ))}
          {active !== null && (
            <div aria-hidden className="pointer-events-none absolute top-1 z-10 rounded-btn border border-line bg-surface px-3 py-2 text-xs whitespace-nowrap text-muted shadow-pop"
              style={{ left: `${x(active)}%`, transform: x(active) > 50 ? "translateX(calc(-100% - 10px))" : "translateX(10px)" }}>
              {labels[active]}
              {series.map((s) => <p key={s.label} className="mt-1 flex items-center gap-2"><span className={`size-2 rounded-full bg-current ${s.tone}`} />{s.label}<strong className="ml-auto pl-3 text-navy">{format(s.values[active])}</strong></p>)}
            </div>
          )}
        </div>
        <span />
        <div aria-hidden className="relative mt-2 h-4 text-xs text-muted">{axisLabels.map((name, i) => (labels.length - 1 - i) % every === 0 && <span key={labels[i]} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(i)}%` }}>{name}</span>)}</div>
      </div>
    </figure>
  );
}
