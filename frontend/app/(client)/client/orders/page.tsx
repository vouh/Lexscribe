"use client";

import { FloatingSearch } from "@/components/ui/floating-search";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ClipboardList, Plus } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { STAGES } from "@/lib/order-labels";
import { isDelivered, OrderList } from "../_components/client-overview";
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
  const open = data.filter((order) => !isDelivered(order));
  const inStage = (current: string) => !stage || (stage === "active" ? current !== "pending" : current === stage);
  const orders = open.filter((o) => inStage(o.stage) && `${o.reference} ${o.quote?.billing_code ?? ""} ${o.billing_codes?.join(" ") ?? ""} ${o.matter_name}`.toLowerCase().includes(needle));
  return (
    <div className="space-y-5">
      <div className="flex w-full items-center gap-3 text-sm text-navy">
        <FloatingSearch value={query} onChange={setQuery} label="Search orders" placeholder="Search orders" />
        <label className="min-w-0"><span className="sr-only">Stage</span><select value={stage} onChange={(e) => setStage(e.target.value)} className={`${inputClass} mt-0! max-w-56`}><option value="">All stages</option><option value="active">All being worked on</option>{STAGES.filter((s) => !["awaiting_payment", "finalised"].includes(s.key)).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <Button className="ml-auto shrink-0" onClick={() => {
          const next = new URLSearchParams(params.toString());
          next.set("new", "1");
          router.replace(`/client/orders?${next}`, { scroll: false });
        }}><Plus className="size-4" />New order</Button>
      </div>
      <Card>
        {orders.length ? <OrderList orders={orders} /> : (
          <EmptyState icon={ClipboardList} title={open.length ? "No orders match" : data.length ? "No orders in progress" : "No orders yet"} description=""
            action={!open.length && data.length ? <Link href="/client/transcripts" className="text-sm font-semibold text-violet hover:underline">View delivered transcripts</Link> : undefined} />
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
