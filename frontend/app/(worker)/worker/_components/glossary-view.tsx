"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import { Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { workerApi } from "@/lib/api/worker";
import { ErrorState, LoadingRows } from "@/components/ui/states";
import { TermList } from "@/features/editor/glossary-panel";
import { useResource } from "@/lib/api/use-resource";

export function GlossaryView() {
  const assignments = useResource(() => workerApi.assignments());
  const open = assignments.data?.filter((a) => a.status !== "offered") ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const current = selected ?? open[0]?.id ?? null;

  if (assignments.loading && !assignments.data) return <Card><LoadingRows /></Card>;
  if (assignments.error) return <Card><ErrorState error={assignments.error} onRetry={assignments.reload} /></Card>;
  if (!current) {
    return (
      <Card>
        <EmptyState
          icon={BookOpen}
          title="No accepted assignments"
          description="Each order has its own glossary of names, places and legal terms. Accept a job to see it."
        />
      </Card>
    );
  }

  return (
    <Card>
      <CardTitle
        action={
          <select
            aria-label="Assignment"
            value={current}
            onChange={(e) => setSelected(e.target.value)}
            className="rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy"
          >
            {open.map((a) => (
              <option key={a.id} value={a.id}>
                {a.order.reference}
                {a.order.matter_name ? ` · ${a.order.matter_name}` : ""}
              </option>
            ))}
          </select>
        }
      >
        Terms
      </CardTitle>
      <TermList key={current} assignmentId={current} />
    </Card>
  );
}
