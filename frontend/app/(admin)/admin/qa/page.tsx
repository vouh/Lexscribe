"use client";

import { BarChart3 } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { Bars } from "@/components/ui/bars";
import { DataTable } from "@/components/ui/data-table";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, words } from "@/lib/order-labels";

type Analytics = {
  workers: { id: string; name: string; score: number | null; scored_jobs: number; tier: string; errors: Record<string, number> }[];
  format_reports: { id: string; reference: string; worker_id: string; created_at: string; result: { ok: boolean; issues: { code: string; message: string }[] } }[];
};

export default function QaPage() {
  const { data, error, loading, reload } = useResource(() => api<Analytics>("/admin/qa-analytics"));
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const errors: Record<string, number> = {};
  for (const w of data.workers) for (const [k, n] of Object.entries(w.errors)) errors[k] = (errors[k] ?? 0) + n;
  const names = new Map(data.workers.map((w) => [w.id, w.name]));
  const scored = data.workers.filter((w) => w.score !== null).sort((a, b) => b.score! - a.score!);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle>Quality score by worker</CardTitle>
          <Bars empty="No scored jobs yet." items={scored.map((w) => ({ label: w.name, value: w.score!, display: w.score!.toFixed(1) }))} />
          <p className="mt-4 text-xs text-muted">Scores use each worker&apos;s latest ten scored jobs.</p>
        </Card>
        <Card>
          <CardTitle>Errors found in review</CardTitle>
          <Bars empty="No errors recorded." items={Object.entries(errors).sort((a, b) => b[1] - a[1]).map(([k, value]) => ({ label: words(k), value }))} />
        </Card>
      </div>
      <Card>
        <CardTitle>Workers</CardTitle>
        {data.workers.length === 0 ? <EmptyState icon={BarChart3} title="No workers yet" description="Transcribers and proofreaders appear here." /> : (
          <DataTable headers={["Worker", "Score", "Scored jobs", "Tier", "Most common error"]}>
            {data.workers.map((w) => {
              const top = Object.entries(w.errors).sort((a, b) => b[1] - a[1])[0];
              return <tr key={w.id}><td className="font-semibold">{w.name}</td><td>{w.score?.toFixed(1) ?? "Unscored"}</td><td>{w.scored_jobs}</td><td>{words(w.tier)}</td><td>{top ? `${words(top[0])} (${top[1]})` : "—"}</td></tr>;
            })}
          </DataTable>
        )}
      </Card>
      <Card>
        <CardTitle>Format validation history</CardTitle>
        {data.format_reports.length === 0 && <p className="text-sm text-muted">No validation reports yet.</p>}
        {data.format_reports.map((r) => (
          <details key={r.id} className="border-b border-line-neutral py-3 text-sm text-navy last:border-0">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3">
              <span className="font-semibold">{r.reference}</span><Badge tone={r.result.ok ? "success" : "warning"}>{r.result.ok ? "Passed" : "Needs changes"}</Badge>
              <span className="text-xs text-muted">{names.get(r.worker_id) ?? "Staff"} · {dateTime(r.created_at)}</span>
            </summary>
            {r.result.issues.length ? <ul className="mt-2 list-disc space-y-1 pl-5">{r.result.issues.map((i, n) => <li key={n}>{i.message}</li>)}</ul> : <p className="mt-2 text-muted">No issues found.</p>}
          </details>
        ))}
      </Card>
    </div>
  );
}
