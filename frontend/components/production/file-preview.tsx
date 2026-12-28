"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, Play, X } from "lucide-react";
import { LocalDocument } from "@/components/documents/document-viewer";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { resolveMediaUrl } from "@/lib/api/client";
import { productionApi, uploadDocument, uploadMime, type Order } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { lengthLabel } from "@/lib/recording-length";

/** Play for recordings, Preview for documents. The same button closes it again. */
export function PreviewButton({ name, recording, open, busy = false, onClick }: { name: string; recording: boolean; open: boolean; busy?: boolean; onClick: () => void }) {
  const Icon = open ? (recording ? X : EyeOff) : recording ? Play : Eye;
  const label = open ? (recording ? "Close player" : "Hide preview") : recording ? "Play" : "Preview";
  return (
    <Button type="button" variant="secondary" className="px-3 py-2 text-xs" disabled={busy} aria-expanded={open} aria-label={`${label}: ${name}`} onClick={onClick}>
      <Icon className="size-4" aria-hidden />{busy ? "Opening…" : label}
    </Button>
  );
}

function Player({ src, video, name }: { src: string; video: boolean; name: string }) {
  const [failed, setFailed] = useState(false);
  const Tag = video ? "video" : "audio";
  return (
    <div className="w-full space-y-2">
      <Tag src={src} controls autoPlay preload="metadata" aria-label={`Player for ${name}`} className="max-h-72 w-full" onError={() => setFailed(true)} onPlaying={() => setFailed(false)} />
      {failed && <p role="alert" className="text-xs text-error">This recording can&apos;t be played right now. Close the player and try again.</p>}
    </div>
  );
}

/** A file still on this device, before it is uploaded. */
export function LocalPreview({ file }: { file: File }) {
  const mime = uploadMime(file);
  const [src, setSrc] = useState<string | null>(null);
  const recording = /^(audio|video)\//.test(mime);
  useEffect(() => {
    if (!recording) return;
    const url = URL.createObjectURL(file);
    // Set after the effect, so the address always matches the file being shown.
    const timer = setTimeout(() => setSrc(url));
    return () => { clearTimeout(timer); URL.revokeObjectURL(url); };
  }, [file, recording]);
  return <div className="w-full">{recording ? src && <Player key={src} src={src} video={mime.startsWith("video/")} name={file.name} /> : <LocalDocument file={file} />}</div>;
}

type Uploaded = Order["media"][number];
const LABEL: Record<string, string> = { original: "Recording", source_transcript: "Transcript to proofread", working: "Reference document" };

function UploadedFile({ orderId, file, name }: { orderId: string; file: Uploaded; name: string }) {
  const [shown, setShown] = useState<{ url: string } | { document: File } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const recording = file.kind === "original";
  const type = recording ? (file.mime_type.startsWith("video/") ? "Video" : "Audio") : file.mime_type === "application/pdf" ? "PDF" : "Word";
  const facts = [type, recording && file.duration_seconds ? lengthLabel(file.duration_seconds) : null, `${Math.max(0.1, file.size_bytes / 1_000_000).toFixed(1)} MB`];

  async function toggle() {
    setFailure(null);
    if (shown) return setShown(null);
    setBusy(true);
    try {
      // A fresh link each time, because links stop working after a few minutes.
      if (recording) {
        const url = resolveMediaUrl((await productionApi.playUpload(orderId, file.id)).url);
        if (!url) throw new Error("This recording can't be opened right now.");
        setShown({ url });
      } else setShown({ document: await uploadDocument(orderId, file.id, `${name}.${type === "PDF" ? "pdf" : "docx"}`) });
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-40"><p className="font-semibold">{name}</p><p className="text-xs text-muted">{facts.filter(Boolean).join(" · ")}</p></div>
      <PreviewButton name={name} recording={recording} open={shown !== null} busy={busy} onClick={() => void toggle()} />
      {shown && ("url" in shown ? <Player src={shown.url} video={type === "Video"} name={name} /> : <div className="w-full"><LocalDocument file={shown.document} /></div>)}
      <InlineError message={failure} />
    </li>
  );
}

/** A client's uploads, once each has passed its security check. `showUnready` also lists the ones that have not. */
export function UploadedFiles({ order, title = "Your files", showUnready = false }: { order: Pick<Order, "id" | "media">; title?: string; showUnready?: boolean }) {
  const ready = order.media.filter((file) => file.kind in LABEL && file.scan_status === "clean");
  const unready = showUnready ? order.media.filter((file) => file.scan_status !== "clean") : [];
  if (!ready.length && !showUnready) return null;
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      <ul className="divide-y divide-line-neutral text-sm text-navy">
        {ready.map((file) => {
          const same = ready.filter((other) => other.kind === file.kind);
          return <UploadedFile key={file.id} orderId={order.id} file={file} name={same.length > 1 ? `${LABEL[file.kind]} ${same.indexOf(file) + 1}` : LABEL[file.kind]} />;
        })}
        {unready.map((file) => (
          <li key={file.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <span className="font-semibold">{LABEL[file.kind] ?? "File"}</span>
            <Badge tone={file.scan_status === "pending" ? "warning" : "error"}>{file.scan_status === "pending" ? "Not checked yet" : "Rejected"}</Badge>
          </li>
        ))}
      </ul>
      {!ready.length && !unready.length && <p className="text-sm text-muted">Nothing uploaded yet.</p>}
    </Card>
  );
}
