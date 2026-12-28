"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ClipboardList, Plus } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { STAGES } from "@/lib/order-labels";
import { OrderList } from "../_components/client-overview";
import { NewOrderDialog } from "../_components/new-order-dialog";

export default function OrdersPage() {
  const router = useRouter();
  const params = useSearchParams();
  const newOpen = params.get("new") === "1";
  const { data, error, loading, reload } = useResource(productionApi.orders);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState(params.get("stage") ?? "");
  function closeNewOrder() {
    const next = new URLSearchParams(params.toString());
    next.delete("new");
    router.replace(`/client/orders${next.size ? `?${next}` : ""}`, { scroll: false });
    reload();
  }
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const needle = query.trim().toLowerCase();
  const inStage = (current: string) => !stage || (stage === "active" ? !["pending", "finalised"].includes(current) : current === stage);
  const orders = data.filter((o) => inStage(o.stage) && `${o.reference} ${o.matter_name}`.toLowerCase().includes(needle));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 text-sm text-navy">
        <label className="min-w-52 flex-1"><span className="sr-only">Search</span><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Matter or reference" className={inputClass} /></label>
        <label><span className="sr-only">Stage</span><select value={stage} onChange={(e) => setStage(e.target.value)} className={inputClass}><option value="">All stages</option><option value="active">All being worked on</option>{STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <Button onClick={() => {
          const next = new URLSearchParams(params.toString());
          next.set("new", "1");
          router.replace(`/client/orders?${next}`, { scroll: false });
        }}><Plus className="size-4" />New order</Button>
      </div>
      <Card>
        {orders.length ? <OrderList orders={orders} /> : (
          <EmptyState icon={ClipboardList} title={data.length ? "No orders match" : "No orders yet"} description="" />
        )}
      </Card>
      {newOpen && <NewOrderDialog onClose={closeNewOrder} onCreated={() => {
        setQuery(""); setStage("");
        router.replace("/client/orders", { scroll: false });
        reload();
      }} />}
    </div>
  );
}
