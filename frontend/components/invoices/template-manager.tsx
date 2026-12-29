"use client";

import { useState } from "react";
import { ArrowLeft, Plus, Star, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { inputClass } from "@/components/ui/data-table";
import { Button } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { invoicesApi, type InvoiceDesign, type InvoiceTemplate } from "@/lib/api/invoices";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { useCan } from "@/lib/auth/access";
import { cn } from "@/lib/utils";
import { DesignEditor } from "./design-editor";
import { InvoicePreview } from "./invoice-preview";

type Editing = { ref?: string; name: string; design: InvoiceDesign };

/** Every invoice template. Ready-made ones are copied when edited; the team's own are changed in place. */
export function TemplateManager({ onClose }: { onClose: () => void }) {
  const { data, error, loading, reload } = useResource(invoicesApi.templates);
  const confirm = useConfirm();
  const canEdit = useCan()("finance.edit");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function act(work: () => Promise<unknown>) {
    setBusy(true); setFailure(null);
    try { await work(); reload(); return true; } catch (cause) { setFailure(errorMessage(cause)); return false; } finally { setBusy(false); }
  }
  const edit = (t: InvoiceTemplate) => { setFailure(null); setEditing(t.builtin ? { name: `${t.name} copy`, design: t.design } : { ref: t.ref, name: t.name, design: t.design }); };
  async function remove(t: InvoiceTemplate) {
    if (await confirm({ title: `Delete ${t.name}?`, message: "Invoices already made with it stay as they are.", confirmLabel: "Delete", tone: "danger" })) void act(() => invoicesApi.removeTemplate(t.ref));
  }

  return <DashboardModal wide title={editing ? (editing.ref ? "Edit template" : "New template") : "Invoice templates"} onClose={onClose}>
    {loading && !data ? <LoadingCard rows={6} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : editing ? <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form className="min-w-0 space-y-4 text-sm text-navy" onSubmit={async (e) => { e.preventDefault(); if (await act(() => invoicesApi.saveTemplate(editing.name.trim(), editing.design, editing.ref))) setEditing(null); }}>
        <button type="button" onClick={() => { setEditing(null); setFailure(null); }} className="inline-flex items-center gap-1.5 text-muted hover:text-navy"><ArrowLeft className="size-4" aria-hidden />Templates</button>
        <label className="block">Name<input required minLength={2} maxLength={80} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={inputClass} /></label>
        <DesignEditor design={editing.design} onChange={(design) => setEditing({ ...editing, design })} />
        <InlineError message={failure} />
        <div className="sticky bottom-0 flex justify-end border-t border-line bg-surface py-3"><Button disabled={busy}>{busy ? "Saving…" : "Save template"}</Button></div>
      </form>
      <div className="min-w-0 lg:sticky lg:top-20 lg:max-h-[76dvh] lg:self-start lg:overflow-y-auto"><InvoicePreview request={{ design: editing.design }} /></div>
    </div> : <div className="space-y-4">
      <InlineError message={failure} />
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {data.templates.map((t) => {
          const first = t.ref === data.default_ref;
          return <li key={t.ref} className="min-w-0 text-sm text-navy">
            <button type="button" disabled={!canEdit} onClick={() => edit(t)} aria-label={`Edit ${t.name}`} className="block w-full">
              {/* eslint-disable-next-line @next/next/no-img-element -- a small picture sent as data */}
              <img src={t.thumbnail} alt="" className={cn("w-full rounded-btn border-2 bg-white", first ? "border-amber" : "border-line hover:border-muted")} />
            </button>
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span className="truncate font-semibold" title={t.name}>{t.name}</span>
              {canEdit && <span className="flex shrink-0">
                <button type="button" disabled={busy || first} aria-label={first ? `${t.name} is used first` : `Use ${t.name} first`} title={first ? "Used first" : "Use first"} onClick={() => void act(() => invoicesApi.makeDefault(t.ref))} className="rounded-btn p-1.5 text-muted hover:text-navy"><Star className={cn("size-4", first && "fill-amber text-amber")} /></button>
                {!t.builtin && <button type="button" disabled={busy} aria-label={`Delete ${t.name}`} onClick={() => void remove(t)} className="rounded-btn p-1.5 text-muted hover:text-error"><Trash2 className="size-4" /></button>}
              </span>}
            </div>
          </li>;
        })}
        {canEdit && <li><button type="button" onClick={() => { setFailure(null); setEditing({ name: "", design: (data.templates.find((t) => t.ref === data.default_ref) ?? data.templates[0]).design }); }}
          className="flex aspect-[17/22] w-full flex-col items-center justify-center gap-2 rounded-btn border-2 border-dashed border-line text-sm font-semibold text-muted hover:border-muted hover:text-navy"><Plus className="size-5" aria-hidden />New template</button></li>}
      </ul>
    </div>}
  </DashboardModal>;
}
