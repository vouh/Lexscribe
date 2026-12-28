"use client";

import { cn } from "@/lib/utils";

export type Period = { kind: "all" | "month" | "custom"; from: string; to: string };
export const ALL_TIME: Period = { kind: "all", from: "", to: "" };

const KINDS: [Period["kind"], string][] = [["all", "All time"], ["month", "Last 1 month"], ["custom", "Custom dates"]];
const FIRST_DAY = "2020-01-01";
const field = "rounded-btn border border-line bg-surface px-3 py-1.5 text-sm text-navy";

/** A date as YYYY-MM-DD in the viewer's own time zone. */
const day = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

function monthAgo() {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  return day(new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), lastDay)));
}

/** Half-typed years such as 0002 are ignored until the date is complete. */
const usable = (date: string) => (date >= FIRST_DAY && date <= day(new Date()) ? date : "");
const backwards = ({ from, to }: Period) => !!usable(from) && !!usable(to) && from > to;

export function periodQuery(period: Period) {
  const query = new URLSearchParams({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  if (period.kind === "month") query.set("start", monthAgo());
  if (period.kind === "custom" && !backwards(period)) {
    if (usable(period.from)) query.set("start", period.from);
    if (usable(period.to)) query.set("end", period.to);
  }
  return query.toString();
}

export function PeriodFilter({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  const today = day(new Date());
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Period" className="inline-flex rounded-btn border border-line bg-surface p-1">
        {KINDS.map(([kind, label]) => (
          <button key={kind} type="button" aria-pressed={value.kind === kind} onClick={() => onChange({ ...value, kind })}
            className={cn("rounded-md px-3 py-1.5 text-sm whitespace-nowrap", value.kind === kind ? "bg-cream-2 font-semibold text-navy" : "text-muted hover:text-navy")}>
            {label}
          </button>
        ))}
      </div>
      {value.kind === "custom" && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <label className="flex items-center gap-2">From<input type="date" value={value.from} min={FIRST_DAY} max={value.to || today} onChange={(e) => onChange({ ...value, from: e.target.value })} className={field} /></label>
          <label className="flex items-center gap-2">To<input type="date" value={value.to} min={value.from || FIRST_DAY} max={today} onChange={(e) => onChange({ ...value, to: e.target.value })} className={field} /></label>
          {backwards(value) && <p role="alert" className="text-error">The From date must be before the To date.</p>}
        </div>
      )}
    </div>
  );
}
