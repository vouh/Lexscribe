"use client";

import type { WorkingMonth } from "@/lib/api/analytics";
import { monthLabel, useSiteMonth } from "@/lib/site-month";

/** `month` is a working month set by an admin; `id` says which one. */
export type Period = { kind: "all" | "24h" | "week" | "month" | "custom" | "working"; from: string; to: string; id?: string };
export const ALL_TIME: Period = { kind: "all", from: "", to: "" };

const KINDS: [Period["kind"], string][] = [["all", "All time"], ["24h", "Last 24 hours"], ["week", "Last 1 week"], ["month", "Last 1 month"], ["custom", "Custom dates"]];
const FIRST_DAY = "2020-01-01";
const field = "rounded-btn border border-line bg-surface px-3 py-1.5 text-sm text-navy";

export const workingPeriod = (month: WorkingMonth): Period => ({ kind: "working", id: month.id, from: month.start, to: month.end });
/** The working month that today falls in. */
export const currentMonth = (months: WorkingMonth[]) => { const today = day(new Date()); return months.find((m) => m.start <= today && today <= m.end); };

/** A date as YYYY-MM-DD in the viewer's own time zone. */
export const day = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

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
  if (period.kind === "24h" || period.kind === "week") query.set("window", period.kind === "24h" ? "24h" : "7d");
  if (period.kind === "month") query.set("start", monthAgo());
  if (period.kind === "custom" && !backwards(period)) {
    if (usable(period.from)) query.set("start", period.from);
    if (usable(period.to)) query.set("end", period.to);
  }
  if (period.kind === "working") { query.set("start", period.from); query.set("end", period.to); }
  return query.toString();
}

export function PeriodFilter({ value, onChange, months = [] }: { value: Period; onChange: (period: Period) => void; /** Working months to choose from. */ months?: WorkingMonth[] }) {
  const { month, historical } = useSiteMonth();
  const today = day(new Date());
  if (historical) return <span className={`${field} font-semibold`}>{monthLabel(month)}</span>;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select aria-label="Period" value={value.kind === "working" ? value.id : value.kind}
        onChange={(e) => { const month = months.find((m) => m.id === e.target.value); onChange(month ? workingPeriod(month) : { kind: e.target.value as Period["kind"], from: "", to: "" }); }} className={`${field} max-w-60`}>
        {KINDS.map(([kind, label]) => <option key={kind} value={kind}>{kind === "all" && month ? "Whole working month" : label}</option>)}
        {months.some((m) => m.start <= today) && <optgroup label="Calendar preview">{months.filter((m) => m.start <= today && m.id === month).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>}
      </select>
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
