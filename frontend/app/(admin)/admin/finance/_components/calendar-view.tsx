"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { analyticsApi, type CalendarEvent } from "@/lib/api/analytics";
import { useResource } from "@/lib/api/use-resource";
import { addDays, fullDay } from "@/lib/dates";
import { money } from "@/lib/order-labels";
import { cn } from "@/lib/utils";
import { applySiteMonth, calendarMonth, monthLabel, useSiteMonth } from "@/lib/site-month";
import { day } from "../../_components/period-filter";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LOOK: Record<CalendarEvent["kind"], string> = {
  order: "bg-violet/10 text-violet", payment: "bg-success-tint text-success-ink",
  payout: "bg-warning-tint text-warning-ink", task: "bg-info-tint text-info",
  delivery: "bg-navy/10 text-navy", activity: "bg-skeleton text-muted",
};
const NAMES: Record<CalendarEvent["kind"], string> = { order: "Orders", payment: "Client payments", payout: "Expert payments", task: "Tasks", delivery: "Deliveries", activity: "Activity" };
const icon = "rounded-btn border border-line p-2 text-navy hover:bg-cream";

export function CalendarView() {
  const { month: applied } = useSiteMonth();
  const [shown, setShown] = useState(calendarMonth());
  const [selected, setSelected] = useState<string | null>(null);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error, loading, reload } = useResource(() => analyticsApi.calendar(zone, shown), [shown]);
  const [year, month] = shown.split("-").map(Number);
  const first = `${shown}-01`;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const start = addDays(first, -offset);
  const weeks = Math.ceil((offset + last) / 7);
  const move = (by: number) => { setSelected(null); setShown(new Date(Date.UTC(year, month - 1 + by, 1)).toISOString().slice(0, 7)); };
  const today = day(new Date());
  const current = calendarMonth();
  const ready = !loading && data?.month.id === shown;
  const events = ready && selected ? data.days[selected]?.events ?? [] : [];
  const hasData = ready && Object.entries(data.days).some(([date, activity]) => date.startsWith(shown) && activity.events.length > 0);

  return <div className="space-y-3">
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Previous month" onClick={() => move(-1)} className={icon}><ChevronLeft className="size-4" /></button>
        <label className="sr-only" htmlFor="calendar-month">Preview month</label>
        <input id="calendar-month" type="month" min="2020-01" max="2099-12" value={shown} onChange={e => { if (/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(e.target.value)) { setShown(e.target.value); setSelected(null); } }} className="rounded-btn border border-line bg-surface px-3 py-2 font-semibold text-navy" />
        <button type="button" aria-label="Next month" onClick={() => move(1)} className={icon}><ChevronRight className="size-4" /></button>
        {shown !== current && <Button variant="secondary" className="px-3 py-2" onClick={() => setShown(current)}>Today</Button>}
        <Button className="ml-auto px-4 py-2" title={!hasData ? "No recorded activity in this month" : undefined} disabled={shown > current || applied === shown || !hasData} onClick={() => applySiteMonth(shown)}>{applied === shown ? "Applied to site" : "Apply to site"}</Button>
      </div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px]">
        {Object.entries(NAMES).map(([kind, label]) => <span key={kind} className={cn("rounded-full px-2 py-1", LOOK[kind as CalendarEvent["kind"]])}>{label}</span>)}
        <span className="inline-flex items-center gap-1 text-muted"><span className="size-1.5 rounded-full bg-green" />Month boundaries</span>
      </div>
      {error ? <ErrorCard error={error} onRetry={reload} /> : <div aria-busy={loading}>
        <table className="w-full table-fixed border-collapse text-navy">
          <caption className="sr-only">Activity for {monthLabel(shown)}</caption>
          <thead><tr>{WEEK.map(name => <th key={name} scope="col" className="border border-line-neutral bg-skeleton py-2 text-xs font-semibold">{name}</th>)}</tr></thead>
          <tbody>{Array.from({ length: weeks }, (_, week) => <tr key={week}>{WEEK.map((_, n) => {
            const date = addDays(start, week * 7 + n);
            const list = ready ? data.days[date]?.events ?? [] : [];
            const edge = date.endsWith("-01") || date === `${shown}-${last}`;
            return <td key={date} className="border border-line-neutral p-0 align-top">
              <button type="button" disabled={!ready} aria-label={`${fullDay(date)}, ${list.length} activities${edge ? ", month boundary" : ""}`} onClick={() => setSelected(date)}
                className={cn("flex h-24 w-full min-w-0 flex-col overflow-hidden p-1 text-left hover:bg-cream focus-visible:outline-violet md:h-32 md:p-2", !date.startsWith(shown) && "opacity-40")}>
                <span className="mb-1 flex w-full items-center gap-1"><span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold", date === today && "bg-amber text-on-accent")}>{Number(date.slice(8))}</span>
                  {edge && <span title={date.endsWith("-01") ? "Month starts" : "Month ends"} className="size-2 shrink-0 rounded-full bg-green" />}</span>
                {list.slice(0, 2).map(item => <span key={item.id} className={cn("mb-1 block w-full shrink-0 truncate rounded px-1 py-0.5 text-[10px] leading-tight md:text-[11px]", LOOK[item.kind])}>
                  {item.amount !== null ? `${item.kind === "payout" ? "Out" : "In"} ${money(item.amount, item.currency ?? "USD")}` : `${item.label}: ${item.name}`}
                </span>)}
                {list.length > 2 && <span className="truncate px-1 text-[10px] font-semibold text-muted">+{list.length - 2} more</span>}
                {loading && <span className="text-[10px] text-muted">Loading...</span>}
              </button>
            </td>;
          })}</tr>)}</tbody>
        </table>
      </div>}
    </Card>
    {selected && <Modal title={fullDay(selected)} onClose={() => setSelected(null)}>
      {!ready ? <LoadingCard rows={3} /> : events.length === 0 ? <p className="py-6 text-center text-sm text-muted">No activity recorded.</p> : <ul className="max-h-[60dvh] divide-y divide-line overflow-y-auto">
        {events.map(item => <li key={item.id} className="flex items-start gap-3 py-3 text-sm first:pt-0">
          <div className="min-w-0 flex-1"><span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold", LOOK[item.kind])}>{item.label}</span>
            <p className="mt-1 break-words font-semibold text-navy">{item.name}</p>
            <p className="mt-0.5 text-xs text-muted">{new Date(item.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{item.person ? ` - ${item.person}` : ""}</p>
            {item.href && selected.slice(0, 7) === applied && <Link href={item.href} className="mt-1 inline-block text-xs font-semibold text-violet hover:underline">Details</Link>}
          </div>
          {item.amount !== null && <span className="shrink-0 font-semibold tabular-nums">{money(item.amount, item.currency ?? "USD")}</span>}
        </li>)}
      </ul>}
    </Modal>}
  </div>;
}
