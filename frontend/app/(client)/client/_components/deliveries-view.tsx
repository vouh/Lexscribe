"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { productionApi } from "@/lib/api/production";
import { canPay, isDelivered, OrderList } from "./client-overview";

export function DeliveriesView() {
  const { data, error, loading, reload } = useResource(async () => {
    const [deliveries, orders] = await Promise.all([api<{ id: string }[]>("/client/deliveries"), productionApi.orders()]);
    // An order reopened for a correction keeps its delivered transcript here.
    const opened = new Set(deliveries.map((delivery) => delivery.id));
    return orders.filter((order) => isDelivered(order) || opened.has(order.id));
  }, [], 10_000);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const needle = query.trim().toLowerCase();
  const orders = data.filter((order) => (!status || (status === "unpaid" ? canPay(order) : order.stage === "finalised" && !canPay(order)))
    && `${order.reference} ${order.matter_name}`.toLowerCase().includes(needle));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 text-sm text-navy">
        <label className="min-w-52 flex-1"><span className="sr-only">Search</span><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search transcripts" className={inputClass} /></label>
        <label><span className="sr-only">Status</span><select value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}><option value="">All statuses</option><option value="unpaid">Pending payment</option><option value="finalised">Finalised</option></select></label>
      </div>
      <Card>
        {orders.length ? <OrderList orders={orders} delivered /> : (
          <EmptyState icon={FileText} title={data.length ? "No transcripts match" : "No delivered transcripts yet"} description="" />
        )}
      </Card>
    </div>
  );
}
