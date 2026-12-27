"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Star } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { adminApi, type WorkerReviews } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, words } from "@/lib/order-labels";
import { Stars, WorkerReviewDialog } from "../_components/worker-review-dialog";

export default function WorkerReviewsPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.workerReviews());
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<WorkerReviews | null>(null);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const workers = data.filter((w) => `${w.name} ${w.email}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="space-y-4">
      <Link href="/admin/workers" className="inline-flex items-center gap-2 text-sm font-semibold text-violet hover:underline"><ArrowLeft className="size-4" aria-hidden />Back to workers</Link>
      <h1 className="font-display text-2xl font-bold text-navy">Worker reviews</h1>
      <label className="block w-full max-w-md text-sm text-navy">Search workers<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} /></label>
      <Card>
        {workers.length === 0 ? <EmptyState icon={Star} title="No workers found" description="" /> : (
          <DataTable headers={["Worker", "Role", "Rating", "Latest review", ""]} minWidth={760}>
            {workers.map((worker) => {
              const latest = worker.reviews[0];
              return (
                <tr key={worker.id}>
                  <td><span className="block font-semibold">{worker.name}</span><span className="text-xs text-muted">{worker.email}</span></td>
                  <td>{words(worker.role)}</td>
                  <td>{worker.average === null ? <span className="text-muted">Not reviewed</span> : <span className="flex items-center gap-2 whitespace-nowrap"><Stars value={worker.average} />{worker.average.toFixed(1)} <span className="text-xs text-muted">({worker.reviews.length})</span></span>}</td>
                  <td className="max-w-72">{latest ? <><span className="block truncate">{latest.comment || "No comment"}</span><span className="text-xs text-muted">{dateTime(latest.created_at)}</span></> : "—"}</td>
                  <td className="text-right"><Button className="px-3 py-1.5" aria-label={`Review ${worker.name}`} onClick={() => setSelected(worker)}>Review</Button></td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </Card>
      {selected && <WorkerReviewDialog worker={selected} onClose={() => setSelected(null)} onChanged={reload} />}
    </div>
  );
}
