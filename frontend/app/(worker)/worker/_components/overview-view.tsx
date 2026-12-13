"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  Clock,
  FileAudio,
  Inbox,
  Keyboard,
  MessageSquareText,
  PenLine,
  Play,
  ShieldCheck,
  Trophy,
  Wallet,
} from "lucide-react";
import { Badge, Card, CardTitle, EmptyState, IconTile, PageHeader } from "@/components/ui/primitives";
import { DonutChart, LineChart } from "@/components/ui/charts";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { workerApi } from "@/lib/api/worker";
import { AssignmentsTable } from "./assignments-table";
import { outcomeMeta, statusMeta } from "@/lib/worker-labels";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import type { Assignment, AssignmentStatus, Overview } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";

const quickActions = [
  { label: "Open Editor", href: "/worker/workspace", icon: PenLine },
  { label: "Job Queue", href: "/worker/queue", icon: Inbox },
  { label: "Assessments", href: "/worker/assessments", icon: ClipboardCheck },
  { label: "QA Feedback", href: "/worker/qa-feedback", icon: MessageSquareText },
  { label: "Leaderboard", href: "/worker/leaderboard", icon: Trophy },
  { label: "Player Shortcuts", href: "/worker/workspace#shortcuts", icon: Keyboard },
];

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

  const header = (action?: React.ReactNode) => (
    <PageHeader
      eyebrow="Worker Dashboard"
      title="Overview"
      description="Your assignments, AI drafts to verify and QA results in one place."
      action={action}
    />
  );

  if (loading && !data) return (<>{header()}<LoadingCard rows={6} /></>);
  if (error || !data) return (<>{header()}<ErrorCard error={error} onRetry={reload} /></>);

  const next = data.assignments.find((a) => a.status === "returned" || a.status === "in_progress");
  const onChange = (updated: Assignment) =>
    setData((prev) => prev && { ...prev, assignments: prev.assignments.map((a) => (a.id === updated.id ? updated : a)) });

  return (
    <>
      {header(
        next && (
          <Link
            href={`/worker/workspace?assignment=${next.id}`}
            className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent shadow-sm hover:bg-amber-hover"
          >
            <Play className="size-4 fill-current" />
            Resume {next.order.reference}
          </Link>
        ),
      )}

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
        </Card>
      )}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={FileAudio} label="Active Jobs" value={String(data.active_jobs)} note={`${data.offers} new offer(s)`} />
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
          value={formatCurrency(data.earnings_this_month)}
          note="From the payroll engine"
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

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardTitle
            action={
              <Link href="/worker/queue" className="flex items-center gap-1 text-sm font-semibold text-violet hover:underline">
                View all <ArrowRight className="size-4" />
              </Link>
            }
          >
            My Assignments
          </CardTitle>
          <AssignmentsTable rows={data.assignments} onChange={onChange} />
        </Card>

        <div className="space-y-6">
          <Card>
            <CardTitle>Quick Actions</CardTitle>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {quickActions.map(({ label, href, icon: Icon }) => (
                <Link
                  key={label}
                  href={href}
                  className="flex flex-col items-center gap-2 rounded-tile bg-cream px-2 py-4 text-center text-xs font-semibold text-navy hover:bg-cream-2"
                >
                  <Icon className="size-6" strokeWidth={1.8} />
                  {label}
                </Link>
              ))}
            </div>
          </Card>

          <Card>
            <CardTitle>Latest QA Feedback</CardTitle>
            {data.latest_reviews.length === 0 ? (
              <EmptyState
                icon={MessageSquareText}
                title="No QA reviews yet"
                description="Scores appear here after a proofreader reviews your work."
              />
            ) : (
              <ul className="space-y-4">
                {data.latest_reviews.map((r) => (
                  <li key={r.id} className="border-b border-line-neutral pb-4 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[13px] font-medium text-navy">{r.order_reference}</span>
                      <Badge tone={outcomeMeta[r.outcome].tone}>
                        {r.score === null ? outcomeMeta[r.outcome].label : `${r.score}`}
                      </Badge>
                    </div>
                    {r.notes && <p className="mt-1 line-clamp-2 text-sm text-navy-soft">{r.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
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
      <p className="mt-5 rounded-btn bg-cream px-4 py-3 text-sm text-navy-soft">
        Clearance: <strong className="text-navy capitalize">{data.clearance_level ?? "Not set"}</strong> · CSR eligible:{" "}
        <strong className="text-navy">{data.csr_eligible ? "Yes" : "No"}</strong>
      </p>
    </Card>
  );
}
