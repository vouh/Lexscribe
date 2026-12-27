"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardList } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import type { Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { dateOnly, FORMAT_LABEL, money, PAYMENT_LABEL, stageInfo, STAGES, words } from "@/lib/order-labels";

const quoteLine = (order: Order) =>
  order.quote ? `${money(order.quote.amount, order.quote.currency)} · ${PAYMENT_LABEL[order.quote.payment_status] ?? words(order.quote.payment_status)}` : "Needs a quote";

function StageBadge({ stage }: { stage: string }) {
  const s = stageInfo(stage);
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

function OpenOrder({ order }: { order: Order }) {
  return (
    <Link href={`/admin/orders/${order.id}`} aria-label={`Open ${order.matter_name || order.reference}`}
      className="inline-flex rounded-btn border border-line px-4 py-2 text-xs font-semibold text-navy hover:bg-cream">Open</Link>
  );
}

export default function AdminOrdersPage() {
  const { data, error, loading, reload } = useResource(operationsApi.orders);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const needle = query.trim().toLowerCase();
  const orders = data.filter(
    (o) => (!stage || o.stage === stage) &&
      (!needle || `${o.reference} ${o.matter_name} ${o.intake?.client_name ?? ""} ${o.intake?.firm ?? ""}`.toLowerCase().includes(needle)),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1 text-sm text-navy">Search
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Reference, matter, client or firm" className={inputClass} />
        </label>
        <label className="text-sm text-navy">Stage
          <select value={stage} onChange={(e) => setStage(e.target.value)} className={inputClass}>
            <option value="">All stages</option>
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {orders.length === 0 ? (
        <Card>
          <EmptyState icon={ClipboardList} title={data.length ? "No orders match" : "No orders yet"}
            description={data.length ? "Change the search or stage." : "New client orders appear here for intake review."} />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line-neutral md:hidden">
            {orders.map((o) => (
              <li key={o.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-sm text-navy"><span className="block font-semibold break-words">{o.matter_name}</span><span className="text-xs text-muted">{o.reference} · {dateOnly(o.created_at)}</span></span>
                  <StageBadge stage={o.stage} />
                </div>
                <div className="flex items-center justify-between gap-3"><span className="text-sm text-navy">{quoteLine(o)}</span><OpenOrder order={o} /></div>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <DataTable headers={["Order", "Client", "Format", "Stage", "Price", "Date", ""]} minWidth={860}>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="max-w-sm"><span className="block font-semibold break-words">{o.matter_name}</span><span className="text-xs text-muted">{o.reference}</span></td>
                  <td>{String(o.intake?.client_name ?? "—")}</td>
                  <td>{FORMAT_LABEL[o.transcript_type] ?? words(o.transcript_type)}</td>
                  <td><StageBadge stage={o.stage} /></td>
                  <td>{quoteLine(o)}</td>
                  <td className="whitespace-nowrap">{dateOnly(o.created_at)}</td>
                  <td><span className="flex justify-end"><OpenOrder order={o} /></span></td>
                </tr>
              ))}
            </DataTable>
          </div>
        </Card>
      )}
    </div>
  );
}
