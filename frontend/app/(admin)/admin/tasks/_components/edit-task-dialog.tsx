"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { adminApi, type AdminTask } from "@/lib/api/admin";
import type { OrderSummary, TranscriptType } from "@/lib/api/worker-types";
import { errorMessage } from "@/lib/api/worker";
import { money, PAYMENT_LABEL, words } from "@/lib/order-labels";
import { caseTypeLabel, tierLabel, transcriptTypeLabel } from "@/lib/worker-labels";
import { Modal } from "./task-dialogs";

const field = "mt-1.5 block w-full rounded-btn border border-line bg-surface px-3 py-2.5 text-sm font-normal text-navy disabled:opacity-60";
const label = "block text-sm font-medium text-navy";
const COURT = ["hearing", "trial", "motion", "deposition", "euo", "sworn_statement"];

/** The browser's own date field wants local time without a zone. */
function localInput(iso: string) {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function EditTaskDialog({ task, onClose, onSaved }: { task: AdminTask; onClose: () => void; onSaved: (task: AdminTask) => void }) {
  const { order } = task;
  const [form, setForm] = useState({
    matter_name: order.matter_name ?? "", due: localInput(task.due_at), pay: task.estimated_pay.toFixed(2), currency: task.pay_currency,
    transcript_type: order.transcript_type, case_type: order.case_type, proceeding_type: order.proceeding_type ?? "", delivery_tier: order.delivery_tier,
    verbatim_mode: order.verbatim_mode, timestamp_mode: order.timestamp_mode ?? (order.timestamps_required ? "speaker_change" : "off"),
    timestamp_interval_seconds: order.timestamp_interval_seconds ?? 60, ai_authorized: order.ai_authorized, max_ai_runs: order.max_ai_runs ?? 3,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<typeof form>) => setForm((now) => ({ ...now, ...change }));
  const plain = form.transcript_type === "plain_verbatim";
  const proceedings = plain ? ["non_court"] : COURT;
  const paid = task.status === "completed";

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const { due, pay, currency, ...values } = form;
    // Only what changed is sent, so an old value the form doesn't offer is never overwritten.
    const changed = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== (order[key as keyof OrderSummary] ?? "")));
    try {
      onSaved(await adminApi.editTask(task.id, {
        ...(due !== localInput(task.due_at) && { due_at: new Date(due).toISOString() }), estimated_pay: pay, pay_currency: currency, order: changed,
      }));
    } catch (cause) { setError(errorMessage(cause)); setBusy(false); }
  }

  return (
    <Modal title="Edit task" wide onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className={`${label} sm:col-span-2`}>Task name<input maxLength={300} value={form.matter_name} onChange={(e) => set({ matter_name: e.target.value })} className={field} /></label>
          <label className={label}>Expert pay<input required type="number" min="0" max="9999999999.99" step="0.01" disabled={paid} value={form.pay} onChange={(e) => set({ pay: e.target.value })} className={field} />
            <span className="mt-1 block text-xs text-muted">{paid ? "Already recorded, so it can't change." : "The expert sees this amount only."}</span></label>
          <label className={label}>Currency<input required pattern="[A-Za-z]{3}" maxLength={3} disabled={paid} value={form.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} className={field} /></label>
          <div className="rounded-btn bg-cream/50 px-4 py-3 text-sm sm:col-span-2 xl:col-span-4">
            <p className="font-semibold">Client price: {task.client_price ? `${money(task.client_price.amount, task.client_price.currency)} · ${PAYMENT_LABEL[task.payment_status ?? ""] ?? words(task.payment_status ?? "")}` : task.company_owned ? "None. This is LexScribe's own work" : "No invoice yet"}</p>
            {!task.company_owned && <p className="mt-1 text-xs text-muted">Experts never see this. It is set on the invoice, in <Link href="/admin/finance?tab=invoices" className="font-semibold text-violet hover:underline">Finance → Invoices</Link>.</p>}
          </div>
          <label className={label}>Due<input required type="datetime-local" value={form.due} onChange={(e) => set({ due: e.target.value })} className={field} /></label>
          <label className={label}>Turnaround<select value={form.delivery_tier} onChange={(e) => set({ delivery_tier: e.target.value as OrderSummary["delivery_tier"] })} className={field}>
            {Object.entries(tierLabel).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
          <label className={label}>Case type<select value={form.case_type} onChange={(e) => set({ case_type: e.target.value as OrderSummary["case_type"] })} className={field}>
            {Object.entries(caseTypeLabel).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
          <label className={label}>Transcript format<select value={form.transcript_type} onChange={(e) => {
            const transcript_type = e.target.value as TranscriptType;
            set(transcript_type === "plain_verbatim" ? { transcript_type, proceeding_type: "non_court" }
              : { transcript_type, verbatim_mode: "true", ...(!COURT.includes(form.proceeding_type) && { proceeding_type: "hearing" }) });
          }} className={field}>{Object.entries(transcriptTypeLabel).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
          <label className={label}>Proceeding<select value={form.proceeding_type} onChange={(e) => set({ proceeding_type: e.target.value })} className={field}>
            {!proceedings.includes(form.proceeding_type) && <option value={form.proceeding_type}>{form.proceeding_type ? words(form.proceeding_type) : "Not recorded"}</option>}
            {proceedings.map((value) => <option key={value} value={value}>{words(value)}</option>)}</select></label>
          <label className={label}>Transcript style<select value={form.verbatim_mode} onChange={(e) => set({ verbatim_mode: e.target.value as OrderSummary["verbatim_mode"] })} className={field}>
            <option value="true">True verbatim</option>{(plain || form.verbatim_mode === "clean") && <option value="clean">Clean verbatim</option>}</select></label>
          <label className={label}>Timestamps<select value={form.timestamp_mode} onChange={(e) => set({ timestamp_mode: e.target.value as typeof form.timestamp_mode })} className={field}>
            <option value="off">Not required</option><option value="periodic">Periodic</option><option value="speaker_change">Speaker change</option></select></label>
          {form.timestamp_mode === "periodic" && <label className={label}>Every (seconds)<input required type="number" min="1" max="3600" value={form.timestamp_interval_seconds} onChange={(e) => set({ timestamp_interval_seconds: Number(e.target.value) })} className={field} /></label>}
          <label className="flex items-center gap-2 text-sm text-navy sm:col-span-2"><input type="checkbox" checked={form.ai_authorized} onChange={(e) => set({ ai_authorized: e.target.checked })} />Allow an AI draft</label>
          {form.ai_authorized && <label className={label}>AI drafts allowed<input required type="number" min="1" max="50" value={form.max_ai_runs} onChange={(e) => set({ max_ai_runs: Number(e.target.value) })} className={field} /></label>}
        </div>
        <p className="text-xs text-muted">To change the expert, use Actions → Assign. Name, format and turnaround belong to the order, so its other tasks change too.</p>
        <InlineError message={error} />
        <div className="flex justify-end gap-3"><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button></div>
      </form>
    </Modal>
  );
}
