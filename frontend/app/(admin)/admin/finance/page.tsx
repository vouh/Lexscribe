"use client";

import Link from "next/link";
import { Receipt } from "lucide-react";
import { Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { DataTable } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { money, ORDER_STATUS, PAYMENT_LABEL, words } from "@/lib/order-labels";

export default function FinancePage() {
  const { data, error, loading, reload } = useResource(operationsApi.margins);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return (
    <Card>
      <CardTitle>Payments and margins by order</CardTitle>
      <p className="mb-4 text-sm text-muted">Client price less the pay agreed on each task. Management only: clients and workers never see this page.</p>
      {data.length === 0 ? <EmptyState icon={Receipt} title="Nothing to compare yet" description="Orders appear once they have a quote or a task." /> : (
        <DataTable headers={["Order", "Status", "Payment", "Client price", "Worker pay", "Margin"]} minWidth={860}>
          {data.map((row) => (
            <tr key={row.order_id}>
              <td><Link href={`/admin/orders/${row.order_id}`} className="font-semibold text-violet">{row.reference}</Link></td>
              <td>{ORDER_STATUS[row.status]?.staff ?? words(row.status)}</td>
              <td>{row.payment_status ? PAYMENT_LABEL[row.payment_status] ?? words(row.payment_status) : "—"}</td>
              <td className="tabular-nums">{row.price ? money(row.price, row.currency ?? "USD") : "Not quoted"}</td>
              <td className="tabular-nums">{row.costs.map((c) => money(c.amount, c.currency)).join(" + ") || "—"}</td>
              <td className="font-semibold tabular-nums">{row.price && !row.costs.length ? "Pay not set" : row.margin !== null ? `${money(row.margin, row.currency ?? "USD")} (${row.margin_pct}%)` : "Not comparable"}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}
