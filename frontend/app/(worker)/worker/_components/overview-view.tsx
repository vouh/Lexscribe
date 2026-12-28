"use client";

import Link from "next/link";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Clock3, FileAudio, ShieldCheck, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { workerApi } from "@/lib/api/worker";
import { caseTypeLabel, dueFmt, statusMeta, taskType, transcriptTypeLabel } from "@/lib/worker-labels";
import { useResource } from "@/lib/api/use-resource";
import { OverviewCharts } from "./overview-charts";

function Stat({ icon: Icon, label, value, note, href, attentionCount = 0, onAttention }: {
  icon: LucideIcon; label: string; value: string; note: string; href?: string;
  attentionCount?: number; onAttention?: () => void;
}) {
  const content = <div className="flex items-center justify-between gap-2">
    <span className="flex min-w-0 items-center gap-2 text-xs text-muted"><Icon className="size-3.5 shrink-0" aria-hidden /><span>{label}</span></span>
    <span className="shrink-0 text-lg font-semibold leading-none tracking-tight tabular-nums text-navy">{value}</span>
  </div>;
  const cls = "dashboard-stat-card block rounded-xl border px-3 py-3";
  return <div className="relative min-w-0">
    {href ? <Link href={href} title={note} className={`${cls} transition-colors hover:border-violet/40 focus-visible:outline-violet`}>{content}</Link>
      : <div className={cls} title={note}>{content}</div>}
    {attentionCount > 0 && <button type="button" onClick={onAttention}
      aria-label={`${attentionCount} ${attentionCount === 1 ? "requirement needs" : "requirements need"} attention before taking new work`}
      title="View requirements" className="absolute -right-1.5 -top-1.5 grid min-h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet">{attentionCount}</button>}
  </div>;
}

export function OverviewView() {
  const { data, error, loading, reload } = useResource(() => workerApi.overview());
  const [showRequirements, setShowRequirements] = useState(false);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const tasks = data.recent_completed_tasks ?? [];
  const hasAssessment = data.blockers.some(blocker => /assessment|test/i.test(blocker));

  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat icon={FileAudio} label="Active tasks" value={String(data.active_jobs)} note={`${data.offers} available to start`} href="/worker/tasks"
        attentionCount={data.blockers.length} onAttention={() => setShowRequirements(true)} />
      <Stat icon={Clock3} label="Audio · 7 days" value={formatDuration(data.audio_seconds_7d)} note="Audio submitted in the last 7 days" />
      <Stat icon={ShieldCheck} label="Quality" value={data.quality.index === null ? "—" : String(data.quality.index)} note={data.quality.index === null ? "No scored tasks yet" : `${data.quality.tier} · ${data.quality.scored_jobs} scored tasks`} href="/worker/reviews" />
      <Stat icon={Wallet} label="Earned · month" value={formatCurrency(data.earnings_this_month, data.earnings_currency)} note={`This month's earnings · ${data.earnings_currency}`} href="/worker/earnings" />
    </div>

    {showRequirements && data.blockers.length > 0 && <Modal title="Before taking new work" onClose={() => setShowRequirements(false)}>
      <ul className="list-disc space-y-2 pl-4 text-sm text-navy-soft">{data.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}</ul>
      <div className="mt-4 flex justify-end"><Link href={hasAssessment ? "/worker/assessments" : "/worker/profile"}
        className="inline-flex items-center gap-1 rounded-btn bg-navy px-3 py-2 text-xs font-semibold text-bg">{hasAssessment ? "Go to assessments" : "My profile"}<ArrowRight className="size-3" /></Link></div>
    </Modal>}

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
