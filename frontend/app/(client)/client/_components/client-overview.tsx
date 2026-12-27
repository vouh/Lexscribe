"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { productionApi, type Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { clientStatus, dateOnly, money } from "@/lib/order-labels";

/** What the client has to do next on an order, or null when it is with us. */
export function nextAction(order: Order): string | null {
  if (clientStatus(order.status).step > 0) return null;
  const recordings = order.media.filter((m) => m.kind === "original" || m.kind === "source_transcript");
  if (!recordings.length) return "Upload your files";
  if (order.media.some((m) => m.scan_status === "infected")) return "Replace a rejected file";
  if (order.media.some((m) => m.scan_status === "pending")) return "Finish checking your files";
  if (order.quote?.payment_status === "unpaid") return "Review and pay your quote";
  if (order.quote?.payment_status === "deposit_paid") return "Authorize the remaining balance";
  return null;
}

export const primaryButton = "inline-flex items-center justify-center rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent shadow-sm hover:bg-amber-hover";

export function ClientOverview() {
  const { data, error, loading, reload } = useResource(productionApi.orders);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const actions = data.map((order) => ({ order, action: nextAction(order) })).filter((x) => x.action);
  const step = (o: Order) => clientStatus(o.status).step;

  if (data.length === 0)
    return (
      <Card>
        <EmptyState icon={FileText} title="Place your first order" description="Tell us about the recording, see your price, then upload your files securely."
          action={<Link href="/client/new-order" className={primaryButton}>New order</Link>} />
      </Card>
    );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <dl className="flex flex-wrap gap-8">
          {[["Waiting on you", actions.length], ["In progress", data.filter((o) => step(o) === 1 || step(o) === 2).length], ["Delivered", data.filter((o) => step(o) === 3).length]].map(([label, value]) => (
            <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="font-display text-3xl font-bold text-navy">{value}</dd></div>
          ))}
        </dl>
        <Link href="/client/new-order" className={primaryButton}>New order</Link>
      </div>

      {actions.length > 0 && (
        <Card>
          <CardTitle>Waiting on you</CardTitle>
          <ul className="divide-y divide-line-neutral">
            {actions.map(({ order, action }) => (
              <li key={order.id}><Link href={`/client/orders/${order.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm hover:underline">
                <span className="text-navy"><strong>{action}</strong><span className="block text-xs text-muted">{order.matter_name} · {order.reference}</span></span>
                {order.quote && <span className="text-navy tabular-nums">{money(order.quote.amount, order.quote.currency)}</span>}
              </Link></li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardTitle action={<Link href="/client/orders" className="text-sm font-semibold text-violet">All orders</Link>}>Recent orders</CardTitle>
        <OrderList orders={data.slice(0, 5)} />
      </Card>
    </div>
  );
}

export function OrderList({ orders }: { orders: Order[] }) {
  return (
    <ul className="divide-y divide-line-neutral">
      {orders.map((o) => {
        const status = clientStatus(o.status);
        return (
          <li key={o.id}><Link href={`/client/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm hover:bg-cream/40">
            <span className="min-w-0"><span className="block font-semibold break-words text-navy">{o.matter_name}</span><span className="text-xs text-muted">{o.reference} · {dateOnly(o.created_at)}</span></span>
            <span className="flex items-center gap-4"><span className="text-navy tabular-nums">{o.quote ? money(o.quote.amount, o.quote.currency) : "Quote pending"}</span><Badge tone={status.tone}>{status.label}</Badge></span>
          </Link></li>
        );
      })}
    </ul>
  );
}
