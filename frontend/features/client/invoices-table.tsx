"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { getClientInvoices, type ClientInvoice } from "@/lib/api/client";
import { clientLoadError, formatDate, formatMoney, statusTone } from "@/features/client/orders-table";
import { InvoiceDownloadButton } from "@/features/client/order-actions";
import { useClientRefresh } from "@/features/client/use-client-refresh";

export function InvoicesTable() {
  const [invoices, setInvoices] = useState<ClientInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const result = await getClientInvoices();
      setInvoices(result.items);
      setNextCursor(result.next_cursor);
    } catch (cause) { setError(clientLoadError(cause)); }
    finally { setLoading(false); }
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
      const result = await getClientInvoices(nextCursor);
      setInvoices((current) => [...current, ...result.items]);
      setNextCursor(result.next_cursor);
    } catch (cause) { setError(clientLoadError(cause)); }
    finally { setMoreBusy(false); }
  }

  return <Card>
    <div className="mb-5 flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold text-navy">Invoices <span className="ml-1 font-sans text-sm font-medium text-muted">{invoices.length}</span></h2><button type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh invoices" className="grid size-10 place-items-center rounded-btn border border-line text-navy hover:bg-bg disabled:opacity-50"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button></div>
    {error && <div role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm leading-6 text-warning-ink">{error}</div>}
    <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Invoice</th><th className="px-3 py-3">Matter / order</th><th className="px-3 py-3">Phase</th><th className="px-3 py-3">Issued</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Amount</th><th className="px-3 py-3 text-right">File</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.invoice_id} className="border-b border-line last:border-0 hover:bg-bg/60"><td className="px-3 py-4 font-semibold text-navy">{invoice.invoice_id}</td><td className="px-3 py-4"><span className="text-navy-soft">{invoice.matter_name}</span><Link href={`/client/orders/${encodeURIComponent(invoice.order_id)}`} className="mt-1 block text-xs text-violet hover:underline">Order {invoice.order_id}</Link></td><td className="px-3 py-4 capitalize text-navy-soft">{invoice.phase}</td><td className="px-3 py-4 text-navy-soft">{formatDate(invoice.issued_at)}</td><td className="px-3 py-4"><Badge tone={statusTone(invoice.status)}>{invoice.status}</Badge></td><td className="px-3 py-4 text-right font-semibold tabular-nums text-navy">{formatMoney(invoice.amount_minor, invoice.currency)}</td><td className="px-3 py-4 text-right"><InvoiceDownloadButton invoiceId={invoice.invoice_id} disabled={!invoice.downloadable} /></td></tr>)}</tbody></table>
      {loading && <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading invoices…</div>}
      {!loading && !error && invoices.length === 0 && <p className="py-10 text-center text-sm text-muted">No invoices are available for your account.</p>}
    </div>
    {nextCursor && !loading && <button type="button" onClick={loadMore} disabled={moreBusy} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy hover:bg-bg disabled:opacity-50">{moreBusy && <LoaderCircle className="size-4 animate-spin" />}{moreBusy ? "Loading…" : "Load more invoices"}</button>}
  </Card>;
}
