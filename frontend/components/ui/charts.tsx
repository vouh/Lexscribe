/**
 * Lightweight SVG charts matching the dashboard design. Swap for a charting library
 * (e.g. Recharts via shadcn/ui charts) when interactivity is needed.
 */

type Series = { label: string; color: string; values: number[] };

export function LineChart({ labels, series, height = 220 }: { labels: string[]; series: Series[]; height?: number }) {
  const w = 640;
  const h = height;
  const pad = { l: 36, r: 12, t: 12, b: 28 };
  const max = Math.ceil(Math.max(...series.flatMap((s) => s.values)) / 25) * 25 || 25;
  const ticks = Array.from({ length: max / 25 + 1 }, (_, i) => i * 25);
  const x = (i: number) => pad.l + (i / (labels.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);

  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap justify-end gap-4 text-sm text-navy">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={series.map((s) => s.label).join(" vs ")}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-line-neutral)" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
              {t}
            </text>
          </g>
        ))}
        {labels.map((l, i) => (
          <text key={l} x={x(i)} y={h - 8} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
            {l}
          </text>
        ))}
        {series.map((s) => {
          const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
          return (
            <g key={s.label}>
              <polygon
                points={`${x(0)},${y(0)} ${pts} ${x(s.values.length - 1)},${y(0)}`}
                fill={s.color}
                opacity="0.06"
              />
              <polyline points={pts} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" />
              {s.values.map((v, i) => (
                <circle key={i} cx={x(i)} cy={y(v)} r="4" fill={s.color}>
                  <title>{`${s.label} · ${labels[i]}: ${v}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

type Slice = { label: string; value: number; color: string };

export function DonutChart({ slices, centerLabel }: { slices: Slice[]; centerLabel: string }) {
  const total = slices.reduce((a, s) => a + s.value, 0) || 1;
  const r = 70;
  const c = 2 * Math.PI * r;
  const lengths = slices.map((s) => (s.value / total) * c);
  const offsets = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0));
  const top = slices.reduce((a, b) => (b.value > a.value ? b : a), slices[0]);

  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 180 180" className="size-44 shrink-0" role="img" aria-label={centerLabel}>
        <g transform="rotate(-90 90 90)">
          {slices.map((s, i) => (
            <circle
              key={s.label}
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth="20"
              strokeDasharray={`${lengths[i]} ${c - lengths[i]}`}
              strokeDashoffset={-offsets[i]}
            />
          ))}
        </g>
        <text x="90" y="88" textAnchor="middle" fontSize="28" fontWeight="700" fill="var(--color-navy)" fontFamily="var(--font-display)">
          {Math.round((top.value / total) * 100)}%
        </text>
        <text x="90" y="110" textAnchor="middle" fontSize="13" fill="var(--color-navy-soft)">
          {top.label}
        </text>
      </svg>
      <ul className="min-w-40 flex-1 space-y-3 text-sm">
        {slices.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-navy">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} />
            <span className="flex-1">{s.label}</span>
            <span className="w-8 text-right font-semibold">{s.value}</span>
            <span className="w-10 text-right text-muted">{Math.round((s.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
