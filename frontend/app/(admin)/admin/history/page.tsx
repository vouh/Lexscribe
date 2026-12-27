"use client";

import Link from "next/link";
import { useState } from "react";
import { History } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/data-table";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { adminApi } from "@/lib/api/admin";
import type { AssignmentStatus } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";
import { dateOnly } from "@/lib/order-labels";
import { statusMeta, taskType } from "@/lib/worker-labels";

const PAGE = 50;

/** Every task, most recently updated first. */
export default function HistoryPage() {
  const [offset, setOffset] = useState(0);
  // One extra row tells us whether there is an older page.
  const { data, error, loading, reload } = useResource(() => adminApi.workHistory(PAGE + 1, offset), [offset]);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const older = data.length > PAGE;
  return (
    <Card>
      {data.length === 0 ? <EmptyState icon={History} title="No work yet" description="" /> : (
        <DataTable headers={["Order", "Worker", "Task type", "Status", "Created", "Submitted"]} minWidth={820}>
          {data.slice(0, PAGE).map((r) => {
            const status = statusMeta[r.status as AssignmentStatus];
            return (
              <tr key={r.id}>
                <td><Link href={`/admin/orders/${r.order_id}`} className="font-semibold text-violet">{r.matter_name || r.order_reference}</Link>{r.matter_name && <span className="block text-xs text-muted">{r.order_reference}</span>}</td>
                <td>{r.worker ?? "Not assigned"}</td>
                <td>{taskType(r.role)}</td>
                <td><Badge tone={status?.tone ?? "neutral"}>{status?.label ?? r.status ?? "—"}</Badge></td>
                <td className="whitespace-nowrap">{r.created_at ? dateOnly(r.created_at) : "—"}</td>
                <td className="whitespace-nowrap">{r.submitted_at ? dateOnly(r.submitted_at) : "—"}</td>
              </tr>
            );
          })}
        </DataTable>
      )}
      {(offset > 0 || older) && (
        <div className="mt-4 flex justify-end gap-3">
          <Button variant="secondary" disabled={!offset || loading} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Newer</Button>
          <Button variant="secondary" disabled={!older || loading} onClick={() => setOffset(offset + PAGE)}>Older</Button>
        </div>
      )}
    </Card>
  );
}
