"use client";

import { useState } from "react";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { acceptedFiles, productionApi, uploadMime, type Order, type UploadKind } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";

type Need = { key: string; label: string; note: string; kind: UploadKind; mediaId?: string; unchecked?: boolean };

const KIND: Record<string, UploadKind> = { original: "recording", source_transcript: "transcript", working: "reference" };
const NAME: Record<UploadKind, string> = { recording: "Recording", transcript: "Transcript to proofread", reference: "Reference document" };

/** Files the order still needs: rejected, never finished checking, or never uploaded. */
function neededFiles(order: Order): Need[] {
  if (!["order_received", "intake_review"].includes(order.status)) return [];
  const needs: Need[] = [];
  for (const [mediaKind, kind] of Object.entries(KIND)) {
    const files = order.media.filter((file) => file.kind === mediaKind);
    files.forEach((file, index) => {
      if (file.scan_status === "clean") return;
      const rejected = file.scan_status === "infected";
      needs.push({
        key: file.id, mediaId: file.id, kind, unchecked: !rejected,
        label: files.length > 1 ? `${NAME[kind]} ${index + 1}` : NAME[kind],
        note: rejected ? "Rejected by our security check. Choose a clean copy." : "The upload or its security check didn't finish.",
      });
    });
    const expected = kind === "recording" ? Number(order.intake?.file_count ?? 1)
      : kind === "transcript" && order.intake?.service === "proofreading" ? 1 : 0;
    for (let index = files.length; index < expected; index++) {
      needs.push({ key: `${kind}-${index}`, kind, label: expected > 1 ? `${NAME[kind]} ${index + 1}` : NAME[kind], note: "Not uploaded yet." });
    }
  }
  return needs;
}

/** Shown only while a file is missing or rejected. */
export function OrderFiles({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const needs = neededFiles(order);
  if (!needs.length) return null;

  async function run(need: Need, work: () => Promise<{ scan_status: string }>) {
    setBusy(need.key); setProgress(0); setFailure(null);
    try {
      if ((await work()).scan_status !== "clean") setFailure("That file was rejected by our security check. Choose a clean copy.");
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(null); onChanged(); }
  }
  const send = (need: Need, file: File) => run(need, async () => {
    const media = /^(audio|video)\//.test(uploadMime(file));
    if ((need.kind === "recording") !== media) throw new Error(need.kind === "recording" ? "Choose an audio or video file." : "Choose a PDF or DOCX file.");
    if (!file.size || file.size > 5_000_000_000) throw new Error("Choose a file between 1 byte and 5 GB.");
    if (file.name.length > 200) throw new Error("File names must be 200 characters or fewer.");
    if (need.mediaId) await productionApi.removeUpload(order.id, need.mediaId);
    return productionApi.upload(order.id, file, need.kind, setProgress);
  });

  return (
    <Card>
      <CardTitle>Files we still need</CardTitle>
      <ul className="divide-y divide-line-neutral text-sm text-navy">
        {needs.map((need) => (
          <li key={need.key} className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
            <div className="min-w-0 flex-1 basis-52">
              <p className="font-semibold">{need.label}</p>
              <p className="text-xs text-muted" role={busy === need.key ? "status" : undefined}>
                {busy !== need.key ? need.note : progress > 0 && progress < 100 ? `Uploading ${progress}%` : "Uploading and checking. Keep this page open."}
              </p>
            </div>
            {need.unchecked && <Button variant="secondary" className="px-4 py-2" disabled={busy !== null} onClick={() => void run(need, () => productionApi.verifyUpload(order.id, need.mediaId!))}>Check again</Button>}
            <label className={`inline-flex cursor-pointer items-center justify-center rounded-btn bg-amber px-4 py-2 font-semibold text-on-accent hover:bg-amber-hover focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-violet ${busy ? "pointer-events-none opacity-50" : ""}`}>
              {need.mediaId ? "Replace file" : "Upload file"}
              <input type="file" className="sr-only" accept={acceptedFiles(need.kind)} disabled={busy !== null} aria-label={`${need.mediaId ? "Replace" : "Upload"} ${need.label}`}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void send(need, file); }} />
            </label>
          </li>
        ))}
      </ul>
      <InlineError message={failure} />
    </Card>
  );
}
