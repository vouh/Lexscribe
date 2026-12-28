"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Check, Trash2, Upload } from "lucide-react";
import { DocumentFile, OriginalFiles, WorkNotes } from "@/components/production/document-files";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { workApi, type Brief } from "@/lib/api/work";
import { errorMessage, notifyAssignmentsChanged } from "@/lib/api/worker";

const MAX_BYTES = 20_000_000;

/** Correct the client's own file: download it, fix it, upload it, submit it. */
export function DocumentWork({ taskId, initial }: { taskId: string; initial: Brief }) {
  const [brief, setBrief] = useState(initial);
  const [busy, setBusy] = useState<"upload" | "submit" | "remove" | null>(null);
  const [checked, setChecked] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function run(kind: "upload" | "submit" | "remove", work: () => Promise<Brief>) {
    setBusy(kind); setFailure(null);
    try { setBrief(await work()); setChecked(false); if (kind === "submit") notifyAssignmentsChanged(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(null); }
  }
  function choose(file: File) {
    if (!/\.(pdf|docx)$/i.test(file.name)) return setFailure("Upload the finished document as Word (.docx) or PDF.");
    if (file.size > MAX_BYTES) return setFailure("The finished document can be up to 20 MB.");
    void run("upload", () => workApi.upload(taskId, file));
  }

  return (
    <div className="space-y-5 text-navy">
      <Link href="/worker/tasks" className="inline-flex items-center gap-2 text-sm font-semibold text-violet hover:underline"><ArrowLeft className="size-4" aria-hidden />Back to tasks</Link>
      <header><h1 className="font-display text-2xl font-bold break-words">{brief.matter_name}</h1><p className="mt-1 text-sm text-muted">{brief.reference}</p></header>
      {brief.status === "submitted_qa" && <p role="status" className="flex items-center gap-2 rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink"><Check className="size-4" aria-hidden />Submitted. An admin is checking it.</p>}
      {brief.status === "completed" && <p role="status" className="flex items-center gap-2 rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink"><Check className="size-4" aria-hidden />Approved.</p>}
      <WorkNotes brief={brief} />

      <Card>
        <CardTitle>1. Get the original</CardTitle>
        <OriginalFiles taskId={taskId} brief={brief} />
      </Card>

      <Card>
        <CardTitle>2. Upload the finished file</CardTitle>
        <div className="space-y-4 text-sm">
          {brief.can_edit && <p className="text-muted">The client gets this exact file. Accept all tracked changes and remove comments first.</p>}
          {brief.finished.length > 0 && (
            <ul className="divide-y divide-line-neutral">
              {brief.finished.map((file) => (
                <DocumentFile key={`${file.format}-${file.uploaded_at}`} path={`/work/${taskId}/finished/${file.format}`} title={file.name} format={file.format} size={file.size_bytes} saveAs={file.name}>
                  {brief.can_edit && <button type="button" disabled={busy !== null} aria-label={`Remove ${file.name}`} onClick={() => void run("remove", () => workApi.remove(taskId, file.format))} className="rounded-btn p-2 text-muted hover:text-error"><Trash2 className="size-4" aria-hidden /></button>}
                </DocumentFile>
              ))}
            </ul>
          )}
          {!brief.can_edit && !brief.finished.length && <p className="text-muted">Nothing uploaded yet.</p>}
          {brief.can_edit && (
            <label className={`inline-flex cursor-pointer items-center gap-2 rounded-btn border border-line px-4 py-2.5 font-semibold hover:bg-cream focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-violet ${busy ? "pointer-events-none opacity-50" : ""}`}>
              <Upload className="size-4" aria-hidden />{busy === "upload" ? "Uploading and checking…" : brief.finished.length ? "Replace, or add the other format" : "Choose Word or PDF"}
              <input type="file" className="sr-only" accept=".pdf,.docx" disabled={busy !== null} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) choose(file); }} />
            </label>
          )}
        </div>
      </Card>

      {brief.can_edit && (
        <Card>
          <CardTitle>3. Submit</CardTitle>
          <div className="space-y-4 text-sm">
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={checked} disabled={!brief.finished.length || busy !== null} onChange={(event) => setChecked(event.target.checked)} />I checked the whole document against the original and the client&apos;s instructions.</label>
            <Button disabled={!checked || !brief.finished.length || busy !== null} onClick={() => void run("submit", () => workApi.submit(taskId))}>{busy === "submit" ? "Submitting…" : "Submit for approval"}</Button>
          </div>
        </Card>
      )}
      <InlineError message={failure} />
    </div>
  );
}
