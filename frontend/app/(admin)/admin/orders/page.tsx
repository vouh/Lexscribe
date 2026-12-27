"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardList } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import type { Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { dateOnly, FORMAT_LABEL, money, ORDER_STATUS, PAYMENT_LABEL, words } from "@/lib/order-labels";

const STAGES = ["Intake", "Production", "Quality review", "Delivered"];
const stageOf = (order: Order) => ORDER_STATUS[order.status]?.step ?? 0;
const quoteLine = (order: Order) =>
  order.quote ? `${money(order.quote.amount, order.quote.currency)} · ${PAYMENT_LABEL[order.quote.payment_status] ?? words(order.quote.payment_status)}` : "Needs a quote";

function StatusBadge({ status }: { status: string }) {
  const s = ORDER_STATUS[status];
  return <Badge tone={s?.tone ?? "neutral"}>{s?.staff ?? words(status)}</Badge>;
}

export default function AdminOrdersPage() {
  const { data, error, loading, reload } = useResource(operationsApi.orders);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [view, setView] = useState<"board" | "table">("board");
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const needle = query.trim().toLowerCase();
  const orders = data.filter(
    (o) => (stage === "" || stageOf(o) === Number(stage)) &&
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
            {STAGES.map((s, i) => <option key={s} value={i}>{s}</option>)}
          </select>
        </label>
        <Button variant="secondary" onClick={() => setView(view === "board" ? "table" : "board")}>{view === "board" ? "Show as table" : "Show as board"}</Button>
      </div>

      {orders.length === 0 ? (
        <Card>
          <EmptyState icon={ClipboardList} title={data.length ? "No orders match" : "No orders yet"}
            description={data.length ? "Change the search or stage." : "New client orders appear here for intake review."} />
        </Card>
      ) : view === "board" ? (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STAGES.map((name, i) => {
            const column = orders.filter((o) => stageOf(o) === i);
            if (stage !== "" && Number(stage) !== i) return null;
            return (
              <section key={name} aria-label={name} className="rounded-card bg-skeleton p-3">
                <h2 className="mb-3 flex justify-between px-1 text-sm font-semibold text-navy">{name}<span className="text-muted">{column.length}</span></h2>
                <ul className="space-y-3">
                  {column.map((o) => (
                    <li key={o.id}>
                      <Link href={`/admin/orders/${o.id}`} className="block rounded-btn border border-line/60 bg-surface p-3 shadow-card hover:border-violet">
                        <span className="block font-mono text-xs text-muted">{o.reference}</span>
                        <span className="my-1 block text-sm font-semibold break-words text-navy">{o.matter_name}</span>
                        <StatusBadge status={o.status} />
                        <span className="mt-2 block text-xs text-muted">{quoteLine(o)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <Card>
          <DataTable headers={["Order", "Client", "Format", "Status", "Quote", "Created"]} minWidth={860}>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/admin/orders/${o.id}`} className="font-semibold text-violet">{o.reference}</Link><span className="block text-xs text-muted">{o.matter_name}</span></td>
                <td>{String(o.intake?.client_name ?? "—")}</td>
                <td>{FORMAT_LABEL[o.transcript_type] ?? words(o.transcript_type)}</td>
                <td><StatusBadge status={o.status} /></td>
                <td>{quoteLine(o)}</td>
                <td>{dateOnly(o.created_at)}</td>
              </tr>
            ))}
          </DataTable>
        </Card>
      )}
    </div>
  );
}
