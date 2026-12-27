"use client";

import Link from "next/link";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

export default function OrdersPage() {
  const { data, error, loading, reload } = useResource(productionApi.orders);
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-4">
    <div className="flex items-center justify-between"><h1 className="font-display text-2xl text-navy">My orders</h1>
      <Link href="/client/new-order" className="font-semibold text-violet">New order</Link></div>
    {!data?.length && <Card>No orders yet. Create an order to upload your recordings.</Card>}
    {data?.map(order => <Link key={order.id} href={`/client/orders/${order.id}`} className="block">
      <Card><p className="text-xs text-muted">{order.reference}</p><h2 className="text-lg font-semibold text-navy">{order.matter_name}</h2>
        <p className="text-sm text-muted">{order.status.replaceAll("_", " ")} · {order.quote ? `${order.quote.currency} ${order.quote.amount} · ${order.quote.payment_status}` : "Awaiting reviewed quote"}</p>
      </Card></Link>)}
  </div>;
}
