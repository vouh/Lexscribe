"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/data-table";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { adminApi, type WorkerReviews } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, words } from "@/lib/order-labels";
import { Stars, WorkerReviewDialog } from "../_components/worker-review-dialog";

export default function WorkerReviewsPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.workerReviews());
  const [selected, setSelected] = useState<WorkerReviews | null>(null);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const workers = data;

  return (
    <div className="space-y-4">
      <Card>
        {workers.length === 0 ? <EmptyState icon={Star} title="No experts found" description="" /> : (
          <DataTable headers={["Expert", "Role", "Rating", "Latest review", ""]} minWidth={760}>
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
