"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, LoaderCircle, RefreshCw, Search } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { ApiError, getClientOrders, type ClientOrderSummary } from "@/lib/api/client";
import { useClientRefresh } from "@/features/client/use-client-refresh";

const filters = ["All", "Active", "Awaiting files", "In transcription", "In quality review", "Ready for delivery", "Complete"] as const;
type Filter = (typeof filters)[number];

export function OrdersTable() {
  const [orders, setOrders] = useState<ClientOrderSummary[]>([]);
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const result = await getClientOrders();
      setOrders(result.items);
      setNextCursor(result.next_cursor);
    } catch (cause) {
      setError(clientLoadError(cause));
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useClientRefresh(() => load(true));

  async function loadMore() {
    if (!nextCursor) return;
    setMoreBusy(true); setError("");
    try {
      const result = await getClientOrders(nextCursor);
      setOrders((current) => [...current, ...result.items]);
      setNextCursor(result.next_cursor);
    } catch (cause) { setError(clientLoadError(cause)); }
    finally { setMoreBusy(false); }
  }

  const visible = useMemo(() => orders.filter((order) => {
    const state = order.status_label.toLowerCase();
    const matchesFilter = filter === "All" || (filter === "Active" ? state !== "complete" && state !== "delivered" : state.includes(filter.toLowerCase()));
    const needle = query.trim().toLowerCase();
    return matchesFilter && (!needle || `${order.order_id} ${order.matter_name} ${order.transcript_type} ${order.proceeding}`.toLowerCase().includes(needle));
  }), [filter, orders, query]);

  return <Card>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl font-bold text-navy">Orders <span className="ml-1 font-sans text-sm font-medium text-muted">{visible.length} of {orders.length}</span></h2><div className="flex items-center gap-2"><label className="flex h-10 min-w-[220px] items-center gap-2 rounded-btn border border-line px-3 text-muted"><Search className="size-4" /><input aria-label="Search orders" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search matters" className="w-full bg-transparent text-sm text-navy outline-none placeholder:text-muted" /></label><button type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh orders" className="grid size-10 place-items-center rounded-btn border border-line text-navy hover:bg-bg disabled:opacity-50"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button></div></div>
    <div className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Filter orders">{filters.map((item) => <button type="button" key={item} aria-pressed={filter === item} onClick={() => setFilter(item)} className={`shrink-0 rounded-pill px-3 py-1.5 text-xs font-semibold ${filter === item ? "bg-navy text-white" : "border border-line bg-white text-muted hover:bg-bg"}`}>{item}</button>)}</div>
    {error && <div role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm leading-6 text-warning-ink">{error}</div>}
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Matter / order</th><th className="px-3 py-3">Transcript</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Due date</th><th className="px-3 py-3 text-right">Amount</th><th className="px-3 py-3" /></tr></thead><tbody>{visible.map((order) => <tr key={order.order_id} className="border-b border-line last:border-0 hover:bg-bg/60"><td className="px-3 py-4"><Link href={`/client/orders/${encodeURIComponent(order.order_id)}`} className="font-bold text-navy hover:text-violet">{order.matter_name}</Link><span className="mt-1 block text-xs text-muted">{order.order_id} · {order.proceeding}</span></td><td className="px-3 py-4 text-navy-soft">{order.transcript_type}</td><td className="px-3 py-4"><Badge tone={statusTone(order.status)}>{order.status_label}</Badge></td><td className="px-3 py-4 text-navy-soft">{formatDate(order.due_at)}</td><td className="px-3 py-4 text-right font-semibold tabular-nums text-navy">{formatMoney(order.total_amount_minor, order.currency)}</td><td className="px-3 py-4 text-right"><Link href={`/client/orders/${encodeURIComponent(order.order_id)}`} className="inline-flex items-center gap-1 font-semibold text-violet hover:underline">Details <ArrowRight className="size-4" /></Link></td></tr>)}</tbody></table>
      {loading && <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading your orders…</div>}
      {!loading && !error && visible.length === 0 && <p className="py-10 text-center text-sm text-muted">{orders.length === 0 ? "You have no orders yet." : "No orders match those filters."}</p>}
    </div>
    {nextCursor && !loading && <button type="button" onClick={loadMore} disabled={moreBusy} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy hover:bg-bg disabled:opacity-50">{moreBusy && <LoaderCircle className="size-4 animate-spin" />}{moreBusy ? "Loading…" : "Load more orders"}</button>}
  </Card>;
}

export function clientLoadError(error: unknown) {
  if (error instanceof ApiError && error.status === 401) return "Sign in to view your orders.";
  if (error instanceof ApiError && error.status === 403) return "Your account does not have access to these orders.";
  if (error instanceof ApiError && error.status === 404) return "Order services are not available yet. No sample records are shown here.";
  return "We could not load your orders. Check your connection and try again.";
}

export function formatMoney(amountMinor: number, currency: string) {
  try {
    if (!Number.isFinite(amountMinor) || !/^[A-Z]{3}$/.test(currency)) throw new Error();
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amountMinor / 100);
  } catch { return `${currency} ${(amountMinor / 100).toFixed(2)}`; }
}

export function formatDate(value: string | null) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export function statusTone(status: string): "success" | "warning" | "error" | "info" | "neutral" {
  const normalized = status.toLowerCase();
  if (normalized.includes("delivered") || normalized.includes("complete") || normalized.includes("paid") || normalized.includes("approved") || normalized.includes("clean")) return "success";
  if (normalized.includes("failed") || normalized.includes("rejected") || normalized.includes("cancelled") || normalized.includes("infected")) return "error";
  if (normalized.includes("await") || normalized.includes("pending") || normalized.includes("scan")) return "warning";
  if (normalized.includes("review") || normalized.includes("progress") || normalized.includes("assigned")) return "info";
  return "neutral";
}
