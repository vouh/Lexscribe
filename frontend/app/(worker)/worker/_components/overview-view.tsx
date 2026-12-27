"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FileAudio,
  Inbox,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Card, CardTitle, EmptyState, IconTile } from "@/components/ui/primitives";
import { DonutChart, LineChart } from "@/components/ui/charts";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { workerApi } from "@/lib/api/worker";
import { AssignmentsTable } from "./assignments-table";
import { statusMeta } from "@/lib/worker-labels";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import type { Assignment, AssignmentStatus, Overview } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";

const dayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

function Kpi({ icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note: string }) {
  return (
    <Card className="flex items-start gap-4">
      <IconTile icon={icon} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-navy">{label}</p>
        <p className="font-display text-2xl font-bold text-navy">{value}</p>
        <p className="mt-1 text-xs text-muted">{note}</p>
      </div>
    </Card>
  );
}

export function OverviewView() {
  const { data, error, loading, reload, setData } = useResource(() => workerApi.overview());

  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const onChange = (updated: Assignment) =>
    setData((prev) => prev && { ...prev, assignments: prev.assignments.map((a) => (a.id === updated.id ? updated : a)) });

  return (
    <>
      {data.blockers.length > 0 && (
        <Card className="mb-6 border-warning-ink/30 bg-warning-tint/40">
          <p className="flex items-center gap-2 font-semibold text-warning-ink">
            <AlertTriangle className="size-4" /> You can&apos;t accept new jobs yet
          </p>
          <ul className="mt-2 list-disc pl-6 text-sm text-navy-soft">
            {data.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          {data.blockers.some((b) => /assessment|test/i.test(b)) && <Link href="/worker/assessments" className="mt-3 inline-block text-sm font-semibold text-violet underline">Go to assessments</Link>}
        </Card>
      )}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={FileAudio} label="Active Jobs" value={String(data.active_jobs)} note={`${data.offers} available to start`} />
        <Kpi icon={Clock} label="Audio Submitted" value={formatDuration(data.audio_seconds_7d)} note="Last 7 days" />
        <Kpi
          icon={ShieldCheck}
          label="Quality Index"
          value={data.quality.index === null ? "Not scored" : `${data.quality.index}`}
          note={`Tier ${data.quality.tier} · ${data.quality.scored_jobs} scored job(s)`}
        />
        <Kpi
          icon={Wallet}
          label="Earnings This Month"
          value={formatCurrency(data.earnings_this_month, data.earnings_currency)}
          note="View earnings for all currencies"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardTitle>Daily Output (audio minutes submitted)</CardTitle>
          <LineChart
            labels={data.daily_output.map((d) => dayFmt.format(new Date(`${d.date}T00:00:00Z`)))}
            series={[{ label: "Last 7 days", color: "#5C4FC5", values: data.daily_output.map((d) => d.audio_minutes) }]}
          />
        </Card>
        <StatusCard data={data} />
      </div>

      <Card className="mt-6">
        <CardTitle
          action={
            <Link href="/worker/tasks" className="flex items-center gap-1 text-sm font-semibold text-violet hover:underline">
              View all <ArrowRight className="size-4" />
            </Link>
          }
        >
          Tasks
        </CardTitle>
        <AssignmentsTable
          rows={data.assignments}
          onChange={onChange}
          emptyTitle="No tasks available yet"
          emptyDescription="New tasks appear here when an administrator publishes them."
        />
      </Card>
    </>
  );
}

function StatusCard({ data }: { data: Overview }) {
  const shown: AssignmentStatus[] = ["in_progress", "returned", "submitted_qa", "offered", "completed"];
  const slices = shown
    .map((s) => ({ label: statusMeta[s].label, value: data.status_counts[s] ?? 0, color: statusMeta[s].color }))
    .filter((s) => s.value > 0);
  return (
    <Card>
      <CardTitle>My Job Status</CardTitle>
      {slices.length === 0 ? (
        <EmptyState icon={Inbox} title="No jobs yet" description="Your job mix appears once you have assignments." />
      ) : (
        <DonutChart centerLabel="Job status breakdown" slices={slices} />
      )}
    </Card>
  );
}
