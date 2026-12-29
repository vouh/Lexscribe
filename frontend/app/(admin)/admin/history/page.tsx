"use client";

import Link from "next/link";
import { useState } from "react";
import { History, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DeleteSelection, toggleSelected } from "@/components/ui/delete-selection";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/data-table";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi } from "@/lib/api/admin";
import type { AssignmentStatus } from "@/lib/api/worker-types";
import { errorMessage } from "@/lib/api/worker";
import { notifyClaimsChanged } from "@/lib/api/use-claim-count";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { dateOnly } from "@/lib/order-labels";
import { statusMeta, taskType } from "@/lib/worker-labels";

const PAGE = 50;

/** Every task, most recently updated first. */
export default function HistoryPage() {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const confirm = useConfirm();
  const canDelete = useCan()("tasks.delete");
  // One extra row tells us whether there is an older page.
  const { data, error, loading, reload } = useResource(() => adminApi.workHistory(PAGE + 1, offset), [offset]);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const older = data.length > PAGE;
  const rows = data.slice(0, PAGE);

  async function remove(ids: string[]) {
    const chosen = rows.filter((row) => ids.includes(row.id));
    const one = ids.length === 1;
    const started = chosen.some((row) => ["in_progress", "returned"].includes(row.status ?? ""));
    if (!await confirm({
      title: one ? "Delete task?" : `Delete ${ids.length} tasks?`,
      message: `${one ? `${chosen[0]?.matter_name || "This task"} will be deleted` : "The selected tasks will be deleted"} here and on the Tasks page.${started ? " An expert has already started, and will lose access and the task's pay." : ""} The order, its files and any saved transcript are kept. This can't be undone.`,
      confirmLabel: "Delete", tone: "danger",
    })) return;
    setDeleting(true); setFailure(null); setNotice(null);
    try {
      const { deleted } = await adminApi.deleteTasks(ids);
      setSelected([]);
      setNotice(deleted === 1 ? "Task deleted." : `${deleted} tasks deleted.`);
      notifyClaimsChanged();
      // The last page may now be empty.
      if (ids.length === rows.length && offset) setOffset(Math.max(0, offset - PAGE));
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setDeleting(false); reload(); }
  }
  const turn = (next: number) => { setSelected([]); setOffset(next); };

  return (
    <Card>
      <InlineError message={failure} />
      {notice && <p role="status" className="mb-4 rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink">{notice}</p>}
      {canDelete && rows.length > 0 && <div className="mb-4"><DeleteSelection ids={rows.filter((row) => !row.delete_blocker).map((row) => row.id)} selected={selected} onChange={setSelected} onDelete={(ids) => void remove(ids)} busy={deleting} /></div>}
      {data.length === 0 ? <EmptyState icon={History} title="No work yet" description="" /> : (
        <DataTable headers={[...(canDelete ? ["Select"] : []), "Order", "Expert", "Task type", "Status", "Created", "Submitted", ...(canDelete ? ["Delete"] : [])]} minWidth={820}>
          {rows.map((r) => {
            const name = `${r.matter_name || "Order"} ${taskType(r.role)}`;
            const kept = r.delete_blocker ? `Can't be deleted: ${r.delete_blocker}` : undefined;
            const status = statusMeta[r.status as AssignmentStatus];
            return (
              <tr key={r.id}>
                {canDelete && <td><input type="checkbox" aria-label={`Select ${name}`} checked={!kept && selected.includes(r.id)} disabled={deleting || !!kept} title={kept} onChange={() => setSelected((now) => toggleSelected(now, r.id))} /></td>}
                <td><Link href={`/admin/orders/${r.order_id}`} className="font-semibold text-violet">{r.matter_name || "Order"}</Link></td>
                <td>{r.worker ?? "Not assigned"}</td>
                <td>{taskType(r.role)}</td>
                <td><Badge tone={status?.tone ?? "neutral"}>{status?.label ?? r.status ?? "—"}</Badge></td>
                <td className="whitespace-nowrap">{r.created_at ? dateOnly(r.created_at) : "—"}</td>
                <td className="whitespace-nowrap">{r.submitted_at ? dateOnly(r.submitted_at) : "—"}</td>
                {canDelete && <td title={kept}><Button className="px-3 py-2.5" variant="secondary" disabled={deleting || !!kept} title={kept ?? "Delete"} aria-label={`Delete ${name}`} onClick={() => void remove([r.id])}><Trash2 className="size-4" aria-hidden /></Button></td>}
              </tr>
            );
          })}
        </DataTable>
      )}
      {(offset > 0 || older) && (
        <div className="mt-4 flex justify-end gap-3">
          <Button variant="secondary" disabled={!offset || loading} onClick={() => turn(Math.max(0, offset - PAGE))}>Newer</Button>
          <Button variant="secondary" disabled={!older || loading} onClick={() => turn(offset + PAGE)}>Older</Button>
        </div>
      )}
    </Card>
  );
}
