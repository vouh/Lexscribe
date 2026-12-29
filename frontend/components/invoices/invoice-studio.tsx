"use client";

import { useRef, useState } from "react";
import { Plus, Save, Send, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { invoicesApi, type AdminInvoice, type InvoiceDesign, type OrderInvoiceState } from "@/lib/api/invoices";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { money } from "@/lib/order-labels";
import { cn } from "@/lib/utils";
import { DesignEditor } from "./design-editor";
import { InvoicePreview } from "./invoice-preview";
import { TemplateStrip } from "./template-strip";

type Line = { id: string; label: string; amount: string };
const cents = (amount: string) => Math.round((Number(amount) || 0) * 100);

/** Write an invoice beside a live picture of it, then send it. */
export function InvoiceStudio({ orderId, order, onSaved, onCancel }: { orderId: string; order: OrderInvoiceState; onSaved: (invoice: AdminInvoice, problem?: string) => void; onCancel: () => void }) {
  const { data, error, loading, reload } = useResource(invoicesApi.templates);
  const [tab, setTab] = useState<"details" | "design">("details");
  const [lines, setLines] = useState<Line[]>(() => (order.lines.length ? order.lines : [{ label: order.invoice?.description || order.matter_name || "Transcription services", amount: order.suggested_amount }])
    .map((line) => ({ ...line, id: crypto.randomUUID() })));
  const [plan, setPlan] = useState(order.payment_plan);
  const [days, setDays] = useState(order.valid_days);
  const [edited, setEdited] = useState<InvoiceDesign | null>(order.design);
  const [template, setTemplate] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "send" | "template" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const start = data.templates.find((t) => t.ref === data.default_ref) ?? data.templates[0];
  const design = edited ?? start.design;
  const chosen = template ?? (edited ? null : start.ref);
  const total = lines.reduce((sum, line) => sum + cents(line.amount), 0);
  const ready = total > 0 && days >= 1 && days <= 90 && lines.every((line) => line.label.trim() && line.amount !== "" && Number(line.amount) >= 0);
  const change = (id: string, part: Partial<Line>) => setLines(lines.map((line) => (line.id === id ? { ...line, ...part } : line)));

  async function save(send: boolean) {
    const written = lines.map((line) => ({ label: line.label.trim(), amount: (cents(line.amount) / 100).toFixed(2) }));
    const described = written.map((line) => line.label).join("; ").slice(0, 2000);
    const body = { client_id: order.client_id, order_id: orderId, current_quote_id: order.quote_id, amount: (total / 100).toFixed(2),
      description: described.length < 3 ? `Invoice: ${described}` : described, payment_plan: plan, valid_days: days, lines: written, design };
    const fingerprint = JSON.stringify(body);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
    setBusy(send ? "send" : "save"); setFailure(null);
    try {
      const made = await invoicesApi.create({ ...body, request_id: request.current.id });
      if (!send) return onSaved(made);
      // The invoice is saved by now, so a failed send is shown with it and can be tried again there.
      try { onSaved(await invoicesApi.send(made.id, crypto.randomUUID())); } catch (cause) { onSaved(made, errorMessage(cause)); }
    } catch (cause) { setFailure(errorMessage(cause)); setBusy(null); }
  }
  async function saveTemplate() {
    if (!naming?.trim()) return;
    setBusy("template"); setFailure(null); setNotice(null);
    try { const saved = await invoicesApi.saveTemplate(naming.trim(), design); setEdited(saved.design); setTemplate(saved.ref); setNaming(null); setNotice("Template saved."); reload(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(null); }
  }

  return <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
    <fieldset disabled={busy !== null} className="min-w-0 space-y-4 text-sm text-navy">
      <div role="group" aria-label="Invoice editor" className="grid grid-cols-2 rounded-btn border border-line p-0.5">
        {(["details", "design"] as const).map((key) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={cn("rounded-btn py-2 font-semibold", tab === key ? "bg-amber text-on-accent" : "hover:bg-cream")}>{key === "details" ? "Details" : "Design"}</button>)}
      </div>
      {tab === "details" ? <>
        <p className="min-w-0"><strong className="block break-words">{order.client_name}</strong><span className="break-all text-xs text-muted">{order.client_email}</span></p>
        {order.price_suggestion && <div className="flex items-center justify-between gap-2 rounded-lg bg-cream p-3 text-xs"><span>Suggested total {money(order.price_suggestion.amount)}</span><Button type="button" variant="secondary" onClick={()=>setLines(order.price_suggestion!.items.map(line=>({...line,id:crypto.randomUUID()})))}>Use suggestion</Button></div>}
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_7rem_2rem] gap-2 text-xs text-muted"><span>Description</span><span>Amount (USD)</span></div>
          {lines.map((line, i) => <div key={line.id} className="grid grid-cols-[1fr_7rem_2rem] items-start gap-2">
            <textarea aria-label={`Description ${i + 1}`} rows={1} maxLength={500} value={line.label} onChange={(e) => change(line.id, { label: e.target.value })} className={`${inputClass} field-sizing-content`} />
            <input aria-label={`Amount ${i + 1}`} type="number" min="0" max="1000000" step="0.01" value={line.amount} onChange={(e) => change(line.id, { amount: e.target.value })} className={inputClass} />
            <button type="button" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter((l) => l.id !== line.id))} className="mt-1.5 inline-flex size-8 items-center justify-center rounded-btn text-muted hover:bg-cream disabled:opacity-30"><X className="size-4" /></button>
          </div>)}
          <div className="flex items-center justify-between gap-3">
            <button type="button" disabled={lines.length >= 40} onClick={() => setLines([...lines, { id: crypto.randomUUID(), label: "", amount: "" }])} className="inline-flex items-center gap-1 font-semibold text-violet"><Plus className="size-4" aria-hidden />Add line</button>
            <span className="text-lg font-semibold tabular-nums">{money(total / 100)}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">Payment<select value={plan} onChange={(e) => setPlan(e.target.value as "split" | "full")} className={inputClass}><option value="split">50% now, 50% after</option><option value="full">In full</option></select></label>
          <label className="block">Valid for (days)<input type="number" min={1} max={90} value={days || ""} onChange={(e) => setDays(Number(e.target.value))} className={inputClass} /></label>
        </div>
      </> : <>
        <TemplateStrip templates={data.templates} chosen={chosen} onPick={(t) => { setTemplate(t.ref); setEdited(t.design); }} />
        <DesignEditor design={design} onChange={(next) => { setEdited(next); setNotice(null); }} />
        {naming === null ? <Button type="button" variant="secondary" onClick={() => { setNaming(""); setNotice(null); }}><Save className="size-4" aria-hidden />Save as template</Button> :
          <div className="flex items-end gap-2"><label className="flex-1">Template name<input autoFocus maxLength={80} value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveTemplate(); } }} className={inputClass} /></label>
            <Button type="button" disabled={naming.trim().length < 2} onClick={() => void saveTemplate()}>{busy === "template" ? "Saving…" : "Save"}</Button></div>}
      </>}
      {notice && <p role="status" className="text-xs text-success-ink">{notice}</p>}
      <InlineError message={failure} />
      <div className="sticky bottom-0 -mx-1 flex flex-wrap justify-end gap-2 border-t border-line bg-surface px-1 py-3">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="button" variant="secondary" disabled={!ready} onClick={() => void save(false)}>{busy === "save" ? "Saving…" : "Save"}</Button>
        <Button type="button" disabled={!ready} onClick={() => void save(true)}><Send className="size-4" aria-hidden />{busy === "send" ? "Sending…" : "Send quotation"}</Button>
      </div>
    </fieldset>
    <div className="min-w-0 lg:sticky lg:top-20 lg:max-h-[76dvh] lg:self-start lg:overflow-y-auto">
      <InvoicePreview request={{ design, order_id: orderId, lines: lines.map(({ label, amount }) => ({ label, amount })), payment_plan: plan, valid_days: days >= 1 && days <= 90 ? days : 14 }} />
    </div>
  </div>;
}
