"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { clientOrders, type ClientOrderStatus } from "@/lib/mock/client";

const filters = ["All", "Active", "Awaiting files", "In transcription", "In quality review", "Ready for delivery", "Complete"] as const;
type Filter = (typeof filters)[number];

export function OrdersTable() {
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const visible = useMemo(() => clientOrders.filter((order) => {
    const matchesFilter = filter === "All" || (filter === "Active" ? order.status !== "Complete" : order.status === filter as ClientOrderStatus);
    const needle = query.trim().toLowerCase();
    return matchesFilter && (!needle || `${order.id} ${order.matter} ${order.type} ${order.proceeding}`.toLowerCase().includes(needle));
  }), [filter, query]);

  return <Card>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl font-bold text-navy">Orders <span className="ml-1 font-sans text-sm font-medium text-muted">{visible.length} of {clientOrders.length}</span></h2><label className="flex h-10 min-w-[220px] items-center gap-2 rounded-btn border border-line px-3 text-muted"><Search className="size-4" /><input aria-label="Search orders" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search matters" className="w-full bg-transparent text-sm text-navy outline-none placeholder:text-muted" /></label></div>
    <div className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Filter orders">{filters.map((item) => <button type="button" key={item} aria-pressed={filter === item} onClick={() => setFilter(item)} className={`shrink-0 rounded-pill px-3 py-1.5 text-xs font-semibold ${filter === item ? "bg-navy text-white" : "border border-line bg-white text-muted hover:bg-bg"}`}>{item}</button>)}</div>
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Matter / order</th><th className="px-3 py-3">Transcript</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Due date</th><th className="px-3 py-3 text-right">Amount</th><th className="px-3 py-3" /></tr></thead><tbody>{visible.map((order) => <tr key={order.id} className="border-b border-line last:border-0 hover:bg-bg/60"><td className="px-3 py-4"><Link href={`/client/orders/${order.id}`} className="font-bold text-navy hover:text-terracotta">{order.matter}</Link><span className="mt-1 block text-xs text-muted">{order.id} · {order.proceeding}</span></td><td className="px-3 py-4 text-navy-soft">{order.type}</td><td className="px-3 py-4"><Badge tone={order.status === "Complete" ? "success" : order.status === "In quality review" ? "info" : "warning"}>{order.status}</Badge></td><td className="px-3 py-4 text-navy-soft">{order.due}</td><td className="px-3 py-4 text-right font-semibold tabular-nums text-navy">{order.amount}</td><td className="px-3 py-4 text-right"><Link href={`/client/orders/${order.id}`} className="inline-flex items-center gap-1 font-semibold text-terracotta hover:underline">Details <ArrowRight className="size-4" /></Link></td></tr>)}</tbody></table>{visible.length === 0 && <p className="py-10 text-center text-sm text-muted">No orders match those filters.</p>}</div>
  </Card>;
}
