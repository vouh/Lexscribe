"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { applySiteMonth, calendarMonth, monthLabel, useSiteMonth } from "@/lib/site-month";

export function SiteMonthBar({ admin }: { admin: boolean }) {
  const { month, historical } = useSiteMonth();
  return <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-xs sm:px-8 ${historical ? "border-amber/40 bg-warning-tint text-warning-ink" : "border-line/50 bg-surface text-muted"}`}>
    <CalendarDays className="size-3.5" aria-hidden />
    <span className="font-semibold">{monthLabel(month)}</span>
    {historical && <><span>Read-only · dated records, not a past-state snapshot</span><button type="button" onClick={() => applySiteMonth(calendarMonth())} className="ml-auto font-semibold underline">Current month</button></>}
    {admin && <Link href="/admin/finance?tab=calendar" className={`${historical ? "" : "ml-auto"} font-semibold text-violet hover:underline`}>Calendar</Link>}
  </div>;
}
