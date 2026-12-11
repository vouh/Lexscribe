import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileAudio,
  Inbox,
  Keyboard,
  MessageSquareText,
  PenLine,
  Play,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Badge, Card, CardTitle, PageHeader, StatCard } from "@/components/ui/primitives";
import { DonutChart, LineChart } from "@/components/ui/charts";
import { AssignmentsTable } from "@/features/worker/assignments-table";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { assignments, qaFeedback, statusMeta, weeklyOutput, workerKpis, workerProfile } from "@/lib/mock/worker";

export const metadata: Metadata = { title: "Worker Overview" };

const quickActions = [
  { label: "Open Editor", href: "/worker/workspace", icon: PenLine },
  { label: "Job Queue", href: "/worker/queue", icon: Inbox },
  { label: "Matter Glossary", href: "/worker/glossary", icon: BookOpen },
  { label: "QA Feedback", href: "/worker/qa-feedback", icon: MessageSquareText },
  { label: "Earnings", href: "/worker/earnings", icon: Wallet },
  { label: "Player Shortcuts", href: "/worker/workspace#shortcuts", icon: Keyboard },
];

export default function WorkerOverviewPage() {
  const next = assignments.find((a) => a.status === "returned" || a.status === "in_progress");
  const counts = (["in_progress", "returned", "submitted_qa", "offered"] as const).map((s) => ({
    s,
    n: assignments.filter((a) => a.status === s).length,
  }));
  const colors = { in_progress: "#3E9B6E", returned: "#C0392B", submitted_qa: "#5C4FC5", offered: "#F0A401" };

  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Overview"
        description="Your assignments, AI drafts to verify and QA results in one place."
        action={
          next && (
            <Link
              href={`/worker/workspace?assignment=${next.id}`}
              className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent shadow-sm hover:bg-amber-hover"
            >
              <Play className="size-4 fill-current" />
              Resume {next.orderRef}
            </Link>
          )
        }
      />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={FileAudio}
          label="Active Jobs"
          value={String(workerKpis.activeJobs.value)}
          trend={workerKpis.activeJobs.trend}
          trendLabel="vs last week"
          spark={workerKpis.activeJobs.spark}
          sparkColor="#3E9B6E"
        />
        <StatCard
          icon={Clock}
          label="Audio This Week"
          value={formatDuration(workerKpis.audioThisWeekSec.value)}
          trend={workerKpis.audioThisWeekSec.trend}
          trendLabel="vs last week"
          spark={workerKpis.audioThisWeekSec.spark}
          sparkColor="#5C4FC5"
        />
        <StatCard
          icon={ShieldCheck}
          label="QA Score"
          value={`${workerKpis.qaScore.value}%`}
          trend={workerKpis.qaScore.trend}
          trendLabel="30-day avg"
          spark={workerKpis.qaScore.spark}
          sparkColor="#0A6E88"
        />
        <StatCard
          icon={Wallet}
          label="Earnings This Month"
          value={formatCurrency(workerKpis.earningsThisMonth.value)}
          trend={workerKpis.earningsThisMonth.trend}
          trendLabel="vs last month"
          spark={workerKpis.earningsThisMonth.spark}
          sparkColor="#F0A401"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardTitle>Weekly Output (audio minutes)</CardTitle>
          <LineChart
            labels={weeklyOutput.days}
            series={[
              { label: "This Week", color: "#5C4FC5", values: weeklyOutput.thisWeek },
              { label: "Last Week", color: "#F0A401", values: weeklyOutput.lastWeek },
            ]}
          />
        </Card>
        <Card>
          <CardTitle>My Job Status</CardTitle>
          <DonutChart
            centerLabel="Job status breakdown"
            slices={counts.map(({ s, n }) => ({ label: statusMeta[s].label, value: n, color: colors[s] }))}
          />
          <p className="mt-5 rounded-btn bg-cream px-4 py-3 text-sm text-navy-soft">
            Clearance: <strong className="text-navy">{workerProfile.clearance}</strong> · CSR eligible:{" "}
            <strong className="text-navy">{workerProfile.csrEligible ? "Yes" : "No"}</strong>
          </p>
        </Card>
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
          <AssignmentsTable rows={assignments.filter((a) => a.status !== "completed")} />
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
            <ul className="space-y-4">
              {qaFeedback.map((f) => (
                <li key={f.orderRef} className="border-b border-line-neutral pb-4 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] font-medium text-navy">{f.orderRef}</span>
                    <Badge tone={f.score >= 95 ? "success" : f.score >= 85 ? "warning" : "error"}>{f.score}%</Badge>
                  </div>
                  <p className="mt-1 text-sm text-navy-soft">{f.note}</p>
                  <p className="mt-1 text-xs text-muted">{f.reviewer}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
