"use client";

import { Card, CardTitle } from "@/components/ui/primitives";
import { workerApi } from "@/lib/api/worker";
import { AssignmentsTable } from "./assignments-table";
import { ErrorState, LoadingRows } from "@/components/ui/states";
import type { Assignment } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";

export function QueueView() {
  const { data, error, loading, reload, setData } = useResource(() => workerApi.assignments());
  const replace = (updated: Assignment) =>
    setData((prev) => prev && prev.map((a) => (a.id === updated.id ? updated : a)).filter((a) => a.status !== "declined"));

  const offers = data?.filter((a) => a.status === "offered") ?? [];
  const active = data?.filter((a) => a.status !== "offered") ?? [];

  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>New Offers</CardTitle>
        {loading && !data ? (
          <LoadingRows rows={2} />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <AssignmentsTable
            rows={offers}
            onChange={replace}
            emptyTitle="No new offers"
            emptyDescription="Offers matched to your skills, clearance and CSR status appear here."
          />
        )}
      </Card>
      <Card>
        <CardTitle>My Assignments</CardTitle>
        {loading && !data ? (
          <LoadingRows />
        ) : error ? null : (
          <AssignmentsTable
            rows={active}
            onChange={replace}
            emptyTitle="No accepted assignments"
            emptyDescription="Accept an offer to start working on it."
          />
        )}
      </Card>
    </div>
  );
}
