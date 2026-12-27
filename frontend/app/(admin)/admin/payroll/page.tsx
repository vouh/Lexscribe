"use client";

import Link from "next/link";
import { useState } from "react";
import { Wallet } from "lucide-react";
import { Badge, Button, Card, CardTitle, EmptyState, type BadgeTone } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { DataTable } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { downloadFile } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, money, words } from "@/lib/order-labels";
import { taskType } from "@/lib/worker-labels";

const TONES: Record<string, BadgeTone> = { paid: "success", payable: "info", disputed: "error" };

export default function PayrollPage() {
  const { data, error, loading, reload } = useResource(operationsApi.payroll);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  async function act(work: () => Promise<unknown>) {
    setBusy(true); setFailure(null);
    try { await work(); reload(); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); }
  }
  const rows = data.filter((r) => !status || r.status === status);

  return (
    <Card>
      <CardTitle action={<Link href="/admin/wallets" className="text-sm font-semibold text-violet">Wallets and payouts</Link>}>Payroll</CardTitle>
      <p className="text-sm text-muted">Agreed task pay is recorded on delivery. Disputed earnings stay blocked until the revision is resolved.</p>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-btn border border-line bg-surface px-3 py-3 text-sm text-navy">
          <option value="">All statuses</option>
          {[...new Set(data.map((r) => r.status))].map((s) => <option key={s} value={s}>{words(s)}</option>)}
        </select>
        <Button variant="secondary" disabled={busy} onClick={() => void act(operationsApi.releaseRetention)}>Release expired retention</Button>
        <Button variant="secondary" disabled={busy} onClick={() => void act(() => downloadFile("/admin/payroll.csv", "lexscribe-payroll.csv"))}>Export CSV</Button>
      </div>
      <InlineError message={failure} />
      {rows.length === 0 ? <EmptyState icon={Wallet} title="No payroll records" description="Records are created when an order is delivered." /> : (
        <DataTable headers={["Worker", "Order", "Task type", "Amount", "Retained", "Status", "Retention ends"]} minWidth={860}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="font-semibold">{r.worker}</td>
              <td><Link href={`/admin/orders/${r.order_id}`} className="text-violet">{r.reference}</Link></td>
              <td>{taskType(r.role)}</td>
              <td className="tabular-nums">{money(r.amount, r.currency)}</td>
              <td className="tabular-nums">{money(r.retained, r.currency)}</td>
              <td><Badge tone={TONES[r.status] ?? "neutral"}>{words(r.status)}</Badge></td>
              <td>{r.release_at ? dateOnly(r.release_at) : "—"}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}
