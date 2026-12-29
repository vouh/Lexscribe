"use client";

import Link from "next/link";
import { PageCharges } from "@/components/production/page-charges";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { FloatingSearch } from "@/components/ui/floating-search";
import { Download, Receipt } from "lucide-react";
import { LocalDocument } from "@/components/documents/document-viewer";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { productionApi, saveFile, type Quote } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { dateOnly, money } from "@/lib/order-labels";
import { usePay } from "../_components/use-pay";
import { useAcceptQuotation } from "../_components/use-accept-quotation";
import { billingStatus, documentKind, documentLabel } from "@/lib/billing";

/** "Pay $8.75 now, $8.75 when the transcript is ready", from the amounts the server worked out. */
function terms({ next_payment: next, currency }: Quote): string | null {
  if (!next) return null;
  const amount = money(next.amount, currency);
  if (next.stage === "balance") return next.payable ? `Final 50%: ${amount} due now` : `Final 50%: ${amount} due when your transcript is ready`;
  return next.later ? `${amount} now, ${money(next.later, currency)} when your transcript is ready` : `${amount} due now`;
}

export default function InvoicesPage() {
  const id = useSearchParams().get("order");
  return id ? <div className="space-y-4"><Invoice id={id} /><PageCharges orderId={id} /></div> : <Invoices />;
}

function Invoices() {
  const { data, error, loading, reload } = useResource(productionApi.orders, [], 10_000);
  const { pay, paying, failure } = usePay();
  const acceptance = useAcceptQuotation(reload);
  const [search, setSearch] = useState("");
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const needle = search.trim().toLowerCase();
  const entries = data.filter(o => o.quote && `${o.matter_name} ${o.quote.billing_code ?? ""} ${o.billing_codes?.join(" ") ?? ""}`.toLowerCase().includes(needle));
  return (
    <div className="space-y-4">
      <FloatingSearch value={search} onChange={setSearch} label="Search billing documents" placeholder="Order name or billing code" />
      <InlineError message={acceptance.failure ?? failure} />
      <Card>
        {!entries.length ? <EmptyState icon={Receipt} title={needle ? "No matches" : "No quotations or invoices yet"} description="" /> : (
          <ul className="divide-y divide-line-neutral">
            {entries.map((o) => {
              const { quote } = o;
              if (!quote) return null;
              const next = quote.next_payment;
              const name = o.matter_name || "Order";
              return (
                <li key={o.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="font-semibold break-words text-navy">{name}</p>
                    <p className="text-xs text-muted">{dateOnly(o.created_at)}</p>
                    <p className="mt-1 text-xs text-muted">{documentLabel(quote)}{quote.billing_code ? ` · ${quote.billing_code}` : ""}</p>
                    {next && <p className="mt-1 text-xs text-navy-soft">{documentKind(quote) === "quotation" ? quote.payment_plan === "split" ? "50% after acceptance, 50% when ready" : "Full payment after acceptance" : terms(quote)}</p>}
                  </div>
                  <span className="text-lg font-bold text-navy tabular-nums">{money(quote.amount, quote.currency)}</span>
                  <Badge tone={next ? "warning" : "success"}>{billingStatus(quote)}</Badge>
                  <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1 sm:min-w-44 sm:justify-end">
                    <Link href={`/client/invoices?order=${o.id}`} aria-label={`View ${documentLabel(quote).toLowerCase()} for ${name}`} className="inline-flex items-center justify-center rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy hover:bg-cream">View</Link>
                    {documentKind(quote) === "quotation" && <Button className="px-5 py-2" disabled={quote.expired || acceptance.accepting !== null} onClick={() => void acceptance.accept(o.id, quote)}>{acceptance.accepting === o.id ? "Accepting…" : "Accept quotation"}</Button>}
                    {quote.payment_status !== "paid" && next?.payable && <Button className="px-5 py-2" disabled={paying !== null} aria-label={`Pay invoice for ${name}`} onClick={() => void pay(o.id)}>{paying === o.id ? "Opening…" : `Pay ${money(next.amount, quote.currency)}`}</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Invoice({ id }: { id: string }) {
  const { data, error, loading, reload } = useResource(() => productionApi.invoice(id), [id], 10_000);
  const { pay, paying, failure } = usePay();
  const acceptance = useAcceptQuotation(reload);
  // Drawn again when it is paid, because it then becomes a receipt.
  const { data: file, error: fileError, loading: fileLoading } = useResource(() => productionApi.invoiceFile(id), [id, data?.invoice_number ?? "", data?.quote.payment_status ?? "", data?.quote.accepted_at ?? ""]);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const { quote } = data;
  const next = quote.next_payment;
  return (
    <div className="w-full min-w-0 space-y-4">
      <Link href="/client/invoices" className="text-sm font-semibold text-violet">Back to invoices</Link>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="min-w-0 text-sm text-navy">
          <h1 className="font-display text-xl font-semibold break-words">{data.order_name || documentLabel(quote)}</h1>
          <p className="mt-1 text-xs text-muted">{documentLabel(quote)} · {data.invoice_number}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2"><strong className="tabular-nums">{money(quote.amount, quote.currency)}</strong>
            <Badge tone={next ? "warning" : "success"}>{billingStatus(quote)}</Badge></p>
          {next && <p className="mt-1 text-xs text-muted">{documentKind(quote) === "quotation" ? quote.payment_plan === "split" ? "50% after acceptance, 50% when ready" : "Full payment after acceptance" : terms(quote)}</p>}
        </div>
        <div className="flex flex-wrap gap-3 max-sm:w-full max-sm:*:flex-1">
          <Button variant="secondary" disabled={!file || fileLoading} onClick={() => file && saveFile(file, `${data.invoice_number ?? "invoice"}.pdf`)}><Download className="size-4" aria-hidden />PDF</Button>
          {documentKind(quote) === "quotation" && <Button disabled={quote.expired || acceptance.accepting !== null} onClick={() => void acceptance.accept(id, quote)}>{acceptance.accepting ? "Accepting…" : "Accept quotation"}</Button>}
          {quote.payment_status !== "paid" && next?.payable && <Button disabled={paying !== null} onClick={() => void pay(id)}>{paying ? "Opening payment…" : `Pay ${money(next.amount, quote.currency)}`}</Button>}
        </div>
      </Card>
      <InlineError message={acceptance.failure ?? failure ?? (fileError ? "The document couldn't be shown. Refresh the page and try again." : null)} />
      {file && !fileLoading ? <LocalDocument key={`${data.invoice_number}-${documentKind(quote)}-${quote.payment_status}`} file={file} tall /> : !fileError && <LoadingCard rows={6} />}
    </div>
  );
}
