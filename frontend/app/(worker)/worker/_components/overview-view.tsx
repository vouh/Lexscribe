"use client";

import {DashboardFeed} from "@/components/operations/dashboard-feed";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Clock3, FileAudio, ShieldCheck, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { api } from "@/lib/api/client";
import { workerApi } from "@/lib/api/worker";
import { caseTypeLabel, dueFmt, statusMeta, taskType, transcriptTypeLabel } from "@/lib/worker-labels";
import { useResource } from "@/lib/api/use-resource";
import { OverviewCharts } from "./overview-charts";

function Stat({ icon: Icon, label, value, note, href }: {
  icon: LucideIcon; label: string; value: string; note: string; href?: string;
}) {
  const content = <div className="flex items-center justify-between gap-2">
    <span className="flex min-w-0 items-center gap-2 text-xs text-muted"><Icon className="size-3.5 shrink-0" aria-hidden /><span>{label}</span></span>
    <span className="shrink-0 text-lg font-semibold leading-none tracking-tight tabular-nums text-navy">{value}</span>
  </div>;
  const cls = "dashboard-stat-card block rounded-xl border px-3 py-3";
  return <div className="relative min-w-0">
    {href ? <Link href={href} title={note} className={`${cls} transition-colors hover:border-violet/40 focus-visible:outline-violet`}>{content}</Link>
      : <div className={cls} title={note}>{content}</div>}
  </div>;
}

type Shift = { id: string; starts_at: string; ends_at: string; pod: string; channel: string; backup: boolean };
/** Upcoming shifts from the rota, in the expert's own time zone. Nothing shows without one. */
function MyShifts() {
  const { data } = useResource(() => api<Shift[]>("/worker/rota"));
  if (!data?.length) return null;
  const at = (value: string) => new Date(value).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return <section className="rounded-2xl border border-line/70 bg-surface px-4 py-3" aria-labelledby="overview-shifts">
    <h2 id="overview-shifts" className="text-sm font-semibold text-navy">My shifts</h2>
    <ul className="divide-y divide-line/60">{data.slice(0, 5).map((shift) => <li key={shift.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs text-navy">
      <span>{at(shift.starts_at)} – {at(shift.ends_at)}</span><span className="text-muted">{shift.pod} · {shift.channel}{shift.backup ? " · Backup" : ""}</span>
    </li>)}</ul>
  </section>;
}

export function OverviewView() {
  const { data, error, loading, reload } = useResource(() => workerApi.overview(), [], 10_000);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const tasks = data.recent_completed_tasks ?? [];

  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat icon={FileAudio} label="Active tasks" value={String(data.active_jobs)} note={`${data.offers} available to start`} href="/worker/tasks" />
      <Stat icon={Clock3} label="Audio · 7 days" value={formatDuration(data.audio_seconds_7d)} note="Audio submitted in the last 7 days" />
      <Stat icon={ShieldCheck} label="Quality" value={data.quality.index === null ? "—" : String(data.quality.index)} note={data.quality.index === null ? "No scored tasks yet" : `${data.quality.tier} · ${data.quality.scored_jobs} scored tasks`} href="/worker/reviews" />
      <Stat icon={Wallet} label="Earned · month" value={formatCurrency(data.earnings_this_month, data.earnings_currency)} note={`This month's earnings · ${data.earnings_currency}`} href="/worker/earnings" />
    </div>


    <DashboardFeed area="worker"/>
    <MyShifts />
    <OverviewCharts daily={data.daily_output} counts={data.status_counts} />

    <section className="overflow-hidden rounded-2xl border border-line/70 bg-surface" aria-labelledby="overview-tasks">
      <div className="flex items-center justify-between gap-3 border-b border-line/60 px-4 py-3"><h2 id="overview-tasks" className="text-sm font-semibold text-navy">Recently completed</h2>
        <Link href="/worker/submitted" className="flex items-center gap-1 text-xs font-semibold text-violet hover:underline">View all<ArrowRight className="size-3" /></Link></div>
      {!tasks.length ? <p className="px-4 py-8 text-center text-xs text-muted">No completed tasks yet.</p>
        : <ul className="divide-y divide-line/60">{tasks.map(task => <li key={task.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap">
          <div className="min-w-0 flex-1 basis-1/2"><Link href={`/worker/tasks/${task.id}`} className="block truncate text-sm font-medium text-navy hover:text-violet">{task.order.matter_name || caseTypeLabel[task.order.case_type]}</Link>
            <p className="mt-1 truncate text-[11px] text-muted">{taskType(task.role)} · {transcriptTypeLabel[task.order.transcript_type]} · {formatDuration(task.audio_seconds)}</p>
          </div>
          <div className="hidden w-32 shrink-0 text-right lg:block"><p className="text-[10px] text-muted">Completed · CT</p>{task.completed_at ? <time dateTime={task.completed_at} className="text-xs tabular-nums text-navy-soft">{dueFmt.format(new Date(task.completed_at))}</time> : <span className="text-xs text-muted">—</span>}</div>
          <Badge tone={statusMeta[task.status].tone}>{statusMeta[task.status].label}</Badge>
          <Link href={`/worker/workspace?assignment=${task.id}`} className="shrink-0 text-xs font-semibold text-violet hover:underline">View transcript</Link>
        </li>)}</ul>}
    </section>
  </div>;
}
