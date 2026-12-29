"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { deliveryFile, downloadDelivery, type Delivery } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { cn } from "@/lib/utils";

type Format = "pdf" | "docx";
const NAMES: Record<Format, string> = { pdf: "PDF", docx: "Word" };

/** Draw every page, so it also works on phones whose browsers can't show a PDF inside a page. */
async function showPdf(data: ArrayBuffer, target: HTMLElement, cancelled: () => boolean) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data });
  try {
    const pdf = await task.promise;
    for (let n = 1; n <= pdf.numPages && !cancelled(); n++) {
      const page = await pdf.getPage(n);
      const width = Math.min(target.clientWidth, 820);
      const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * Math.min(window.devicePixelRatio || 1, 2) });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${width}px`;
      canvas.className = "mx-auto mb-4 block bg-white shadow-card";
      canvas.setAttribute("role", "img");
      const text = await page.getTextContent();
      canvas.setAttribute("aria-label", `Page ${n} of ${pdf.numPages}. ${text.items.map((item) => ("str" in item ? item.str : "")).join(" ")}`);
      if (cancelled()) return;
      target.append(canvas);
      await page.render({ canvas, viewport }).promise;
    }
  } finally { void task.destroy(); }
}

async function showWord(data: ArrayBuffer, target: HTMLElement, cancelled: () => boolean) {
  const { renderAsync } = await import("docx-preview");
  const page = document.createElement("div");
  await renderAsync(data, page, undefined, { inWrapper: false, ignoreLastRenderedPageBreak: true });
  // The library leaves the document's default font off paragraphs that name no style.
  for (const paragraph of page.querySelectorAll("p:not([class])")) paragraph.className = "docx_normal";
  if (cancelled()) return;
  page.className = "document-word mx-auto w-fit text-black";
  target.append(page);
}

/** A PDF or Word file from this device, shown before it is uploaded. */
export function LocalDocument({ file, tall = false }: { file: File; tall?: boolean }) {
  const pages = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"opening" | "shown" | "failed">("opening");
  useEffect(() => {
    let stopped = false;
    const target = document.createElement("div");
    pages.current?.replaceChildren(target);
    file.arrayBuffer()
      .then((data) => (stopped ? undefined : (/\.pdf$/i.test(file.name) ? showPdf : showWord)(data, target, () => stopped)))
      .then(() => { if (!stopped) setState("shown"); }, () => { if (!stopped) setState("failed"); });
    return () => { stopped = true; };
  }, [file]);
  return (
    <div className={cn("overflow-auto rounded-btn bg-skeleton p-3", tall ? "max-h-[80dvh]" : "max-h-96")} tabIndex={0} aria-label={`Preview of ${file.name}`}>
      {state === "opening" && <p role="status" className="py-6 text-center text-sm text-muted">Opening the document…</p>}
      {state === "failed" && <p role="alert" className="py-6 text-center text-sm text-error">This file can&apos;t be shown here. Check that it opens on your device.</p>}
      <div ref={pages} />
    </div>
  );
}

/** Read a finished transcript exactly as the client gets it, as PDF or Word, then download it. */
export function DocumentViewer({ orderId, reference, title, delivery, action, onClose }: { orderId: string; reference: string; title: string; delivery: Pick<Delivery, "id" | "version" | "formats">; /** Shown beside the download button. */ action?: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<Format>(delivery.formats[0] ?? "pdf");
  const [loaded, setLoaded] = useState<Format | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const { id, version } = delivery;

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useEffect(() => {
    let stopped = false;
    const target = document.createElement("div");
    pages.current?.replaceChildren(target);
    deliveryFile(orderId, id, format)
      .then((data) => (stopped ? undefined : (format === "pdf" ? showPdf : showWord)(data, target, () => stopped)))
      .then(() => { if (!stopped) { setLoaded(format); setError(null); } })
      .catch((e) => { if (!stopped) { setLoaded(format); setError(errorMessage(e)); } });
    return () => { stopped = true; };
  }, [orderId, id, format]);

  async function download() {
    setDownloading(true);
    try { await downloadDelivery(orderId, reference, { id, version }, format); setError(null); }
    catch (e) { setError(errorMessage(e)); }
    finally { setDownloading(false); }
  }

  return (
    <dialog ref={dialog} aria-labelledby="document-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto h-[94dvh] w-[calc(100%-1rem)] max-w-5xl overflow-hidden rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/60 sm:w-[calc(100%-2rem)]">
      <div className="flex h-full flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1 basis-40"><h2 id="document-title" className="truncate font-display text-lg font-semibold">{title}</h2><p className="text-xs text-muted">Version {version}</p></div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Document type" className="flex rounded-btn border border-line p-0.5">
              {delivery.formats.map((f) => (
                <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}
                  className={cn("rounded-btn px-3 py-1.5 text-xs font-semibold", format === f ? "bg-navy text-surface" : "text-muted hover:text-navy")}>{NAMES[f]}</button>
              ))}
            </div>
            {action}
            <Button className="px-3 py-2 text-xs" disabled={downloading} onClick={() => void download()}><Download className="size-4" aria-hidden />{downloading ? "Downloading…" : `Download ${NAMES[format]}`}</Button>
            <button type="button" aria-label="Close document" onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream"><X className="size-5" /></button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-auto bg-skeleton p-3 sm:p-5" tabIndex={0} aria-label="Document pages">
          <InlineError message={error} />
          {loaded !== format && <p role="status" className="py-10 text-center text-sm text-muted">Opening the {NAMES[format]} document…</p>}
          <div ref={pages} />
        </div>
      </div>
    </dialog>
  );
}
