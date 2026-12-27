"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardList } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { CLIENT_STEPS, clientStatus } from "@/lib/order-labels";
import { OrderList, primaryButton } from "../_components/client-overview";

export default function OrdersPage() {
  const { data, error, loading, reload } = useResource(productionApi.orders);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const needle = query.trim().toLowerCase();
  const orders = data.filter((o) => (stage === "" || clientStatus(o.status).step === Number(stage)) && `${o.reference} ${o.matter_name}`.toLowerCase().includes(needle));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 text-sm text-navy">
        <label className="min-w-52 flex-1">Search<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Matter or reference" className={inputClass} /></label>
        <label>Stage<select value={stage} onChange={(e) => setStage(e.target.value)} className={inputClass}><option value="">All stages</option>{CLIENT_STEPS.map((s, i) => <option key={s} value={i}>{s}</option>)}</select></label>
        <Link href="/client/new-order" className={primaryButton}>New order</Link>
      </div>
      <Card>
        {orders.length ? <OrderList orders={orders} /> : (
          <EmptyState icon={ClipboardList} title={data.length ? "No orders match" : "No orders yet"} description={data.length ? "Change the search or stage." : "Create an order to upload your recordings."} />
        )}
      </Card>
    </div>
  );
}
