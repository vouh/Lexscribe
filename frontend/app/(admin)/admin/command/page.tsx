"use client";

import { PageHeader, Card, CardTitle, Badge } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

const severityTone = {
  critical: "error",
  warning: "warning",
  info: "info",
} as const;

export default function CommandIntelPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.commandIntel());

  if (loading && !data) {
    return (
      <>
        <PageHeader eyebrow="Admin Dashboard" title="Command Center" description="Operations intelligence for transcription." />
        <LoadingCard rows={6} />
      </>
    );
  }
  if (error || !data) {
    return (
      <>
        <PageHeader eyebrow="Admin Dashboard" title="Command Center" />
        <ErrorCard error={error} onRetry={reload} />
      </>
    );
  }

  const kpis = [
    { label: "Active roster", value: data.active_roster },
    { label: "In progress", value: data.assignments_in_progress },
    { label: "In QA", value: data.assignments_in_qa },
    { label: "Open offers", value: data.assignments_offered },
    { label: "Completed", value: data.assignments_completed },
    { label: "Avg quality", value: data.avg_quality_index ?? "—" },
    { label: "Verified workers", value: data.workers_verified },
    { label: "Pending verify", value: data.workers_pending_verification },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Admin Dashboard"
        title="Command Center"
        description="CEO-style ops intel for LexScribe — roster, QA load, quality and top workers (no RDP)."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{k.label}</p>
            <p className="mt-1 font-display text-2xl font-bold text-navy">{k.value}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle>Alarms</CardTitle>
          {data.alarms.length === 0 ? (
            <p className="text-sm text-muted">No active alarms.</p>
          ) : (
            <ul className="space-y-3">
              {data.alarms.map((a) => (
                <li key={a.code} className="flex items-start gap-3 text-sm">
                  <Badge tone={severityTone[a.severity as keyof typeof severityTone] ?? "neutral"}>
                    {a.severity}
                  </Badge>
                  <span className="text-navy">{a.message}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>Top workers</CardTitle>
          <ul className="space-y-3 text-sm">
            {data.top_workers.length === 0 && <li className="text-muted">No ranked workers yet.</li>}
            {data.top_workers.map((w) => (
              <li key={w.rank} className="flex items-center justify-between border-b border-line-neutral pb-2">
                <span className="font-semibold text-navy">
                  #{w.rank} {w.display_name}
                </span>
                <span className="text-muted">composite {w.composite}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
