"use client";

import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

type Analytics = {
  workers: { id: string; name: string; score: number | null; scored_jobs: number; tier: string; errors: Record<string, number> }[];
  format_reports: { id: string; reference: string; worker_id: string; source_hash: string; created_at: string;
    result: { ok: boolean; issues: { code: string; message: string }[] } }[];
};
export default function QaPage() {
  const { data, error, loading, reload } = useResource(() => api<Analytics>("/admin/qa-analytics"));
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-4"><h1 className="font-display text-2xl text-navy">QA analytics</h1>
    <p className="text-sm text-muted">Quality scores use the latest ten scored jobs. Error categories show recorded review history.</p>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data?.workers.map(w => <Card key={w.id}>
      <h2 className="font-semibold text-navy">{w.name}</h2><p className="my-2 text-sm text-muted">{w.score ?? "Unscored"} · {w.tier} · {w.scored_jobs} scored jobs</p>
      <dl className="space-y-1 text-sm text-navy">{Object.entries(w.errors).map(([name, count]) => <div key={name} className="flex justify-between"><dt>{name.replaceAll("_", " ")}</dt><dd>{count}</dd></div>)}</dl>
    </Card>)}</div>
    <Card><h2 className="font-display text-xl text-navy">Format validation history</h2>
      {!data?.format_reports.length && <p className="mt-2 text-sm text-muted">No validation reports yet.</p>}
      {data?.format_reports.map(r => <details key={r.id} className="border-b border-line py-3 text-sm text-navy">
        <summary className="cursor-pointer">{r.reference} · {r.result.ok ? "Passed" : "Needs changes"} · {new Date(r.created_at).toLocaleString()}</summary>
        <p className="mt-2 break-all text-xs text-muted">Worker {r.worker_id} · Source {r.source_hash}</p>
        <ul className="mt-2 space-y-1">{r.result.issues.map((i, index) => <li key={index}>{i.code} · {i.message}</li>)}</ul>
      </details>)}
    </Card>
  </div>;
}
