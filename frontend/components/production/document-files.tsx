"use client";

import { useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { LocalDocument } from "@/components/documents/document-viewer";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { downloadFile, openDocument } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import type { Brief, DocumentFormat } from "@/lib/api/work";
import { PreviewButton } from "./file-preview";

const TYPE: Record<DocumentFormat, string> = { pdf: "PDF", docx: "Word" };

/** One document with Preview and Download. `path` is where the server keeps it. */
export function DocumentFile({ path, title, format, size, saveAs, children }: { path: string; title: string; format: DocumentFormat; size: number; saveAs: string; children?: ReactNode }) {
  const [shown, setShown] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function run(work: () => Promise<void>) {
    setBusy(true); setFailure(null);
    try { await work(); } catch (cause) { setFailure(errorMessage(cause)); } finally { setBusy(false); }
  }
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-40"><p className="font-semibold break-words">{title}</p><p className="text-xs text-muted">{TYPE[format]} · {Math.max(0.1, size / 1_000_000).toFixed(1)} MB</p></div>
      <PreviewButton name={title} recording={false} open={shown !== null} busy={busy} onClick={() => (shown ? setShown(null) : void run(async () => setShown(await openDocument(path, saveAs))))} />
      <Button type="button" variant="secondary" className="px-3 py-2 text-xs" disabled={busy} aria-label={`Download ${title}`} onClick={() => void run(() => downloadFile(path, saveAs))}><Download className="size-4" aria-hidden />Download</Button>
      {children}
      {shown && <div className="w-full"><LocalDocument file={shown} tall /></div>}
      <InlineError message={failure} />
    </li>
  );
}

export function OriginalFiles({ taskId, brief }: { taskId: string; brief: Brief }) {
  if (!brief.originals.length) return <p className="text-sm text-muted">No checked file is available.</p>;
  return (
    <ul className="divide-y divide-line-neutral text-sm text-navy">
      {brief.originals.map((file, i) => (
        <DocumentFile key={file.id} path={`/work/${taskId}/originals/${file.id}`} format={file.format} size={file.size_bytes}
          title={brief.originals.length > 1 ? `Client's document ${i + 1}` : "Client's document"} saveAs={`${brief.reference}-original${brief.originals.length > 1 ? `-${i + 1}` : ""}.${file.format}`} />
      ))}
    </ul>
  );
}

/** Instructions and corrections. Nothing is shown when there are none. */
export function WorkNotes({ brief }: { brief: Brief }) {
  const box = "rounded-btn border px-4 py-3 text-sm text-navy";
  return (
    <>
      {brief.return_note && <div className={`${box} border-amber bg-amber/10`}><p className="font-semibold">Changes needed</p><p className="mt-1 whitespace-pre-wrap break-words">{brief.return_note}</p></div>}
      {brief.revision && <div className={`${box} border-amber bg-amber/10`}><p className="font-semibold">The client asked for a correction</p><p className="mt-1 whitespace-pre-wrap break-words">{brief.revision.reason}</p>{brief.revision.notes && <p className="mt-2 text-xs text-muted">Admin: {brief.revision.notes}</p>}</div>}
      {brief.client_notes && <div className={`${box} border-line bg-surface`}><p className="font-semibold">Client&apos;s instructions</p><p className="mt-1 whitespace-pre-wrap break-words">{brief.client_notes}</p></div>}
    </>
  );
}
