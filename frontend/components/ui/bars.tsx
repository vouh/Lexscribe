/** Labelled horizontal bars: one hue, every value written out, so no legend or colour key is needed. */
export function Bars({ items, empty = "Nothing to show yet.", max: fixedMax }: { items: { label: string; value: number; display?: string }[]; empty?: string; /** Full bar length, such as 100 for scores. Defaults to the largest value. */ max?: number }) {
  const max = fixedMax ?? Math.max(...items.map((i) => i.value), 0);
  if (!max) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.label} title={`${item.label}: ${item.display ?? item.value}`} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-navy">{item.label}</span>
          <span className="h-2.5" aria-hidden>
            {item.value > 0 && (
              <span className="block h-full rounded-r bg-violet" style={{ width: `${Math.max((item.value / max) * 100, 1)}%` }} />
            )}
          </span>
          <span className="min-w-8 text-right font-semibold tabular-nums text-navy">{item.display ?? item.value}</span>
        </li>
      ))}
    </ul>
  );
}
