"use client";

import { useState } from "react";
import { Paperclip, X } from "lucide-react";
import { InlineError } from "@/components/ui/states";
import { operationsApi } from "@/lib/api/operations";
import { downloadAttachment, type Attachment } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";

const size = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** Files that go with a finished transcript. Admins can add more, and remove them until the client has them. */
export function DeliveryFiles({ orderId, deliveryId, files, edit }: { orderId: string; deliveryId: string; files: Attachment[]; edit?: { locked: boolean; onChanged: () => void } }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>, changed = true) {
    setBusy(true); setError(null);
    try { await work(); if (changed) edit?.onChanged(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  if (!files.length && !edit) return null;
  return (
    <div className="space-y-2 text-sm text-navy">
      {files.length > 0 && <ul aria-label="Attachments" className="space-y-1">
        {files.map((file) => (
          <li key={file.id} className="flex items-center gap-2">
            <Paperclip className="size-3.5 shrink-0 text-muted" aria-hidden />
            <button type="button" disabled={busy} onClick={() => void run(() => downloadAttachment(orderId, deliveryId, file), false)}
              className="min-w-0 truncate text-left font-semibold text-violet hover:underline">{file.name}</button>
            <span className="shrink-0 text-xs text-muted">{size(file.size_bytes)}</span>
            {edit && !edit.locked && <button type="button" disabled={busy} aria-label={`Remove ${file.name}`} onClick={() => void run(() => operationsApi.removeAttachment(orderId, deliveryId, file.id))}
              className="rounded-btn p-1 text-muted hover:bg-cream hover:text-terracotta"><X className="size-3.5" aria-hidden /></button>}
          </li>
        ))}
      </ul>}
      {edit && <label className={`inline-flex cursor-pointer items-center gap-2 font-semibold text-violet focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-violet hover:underline ${busy ? "pointer-events-none opacity-50" : ""}`}>
        <Paperclip className="size-4" aria-hidden />{busy ? "Working…" : "Attach a file"}
        <input type="file" className="sr-only" disabled={busy} accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.txt"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            if (file.size > 10 * 1024 * 1024) { setError("Each file must be 10 MB or smaller."); return; }
            void run(() => operationsApi.attachFile(orderId, deliveryId, file));
          }} />
      </label>}
      <InlineError message={error} />
    </div>
  );
}
