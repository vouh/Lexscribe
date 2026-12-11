"use client";

import { useState, type FormEvent } from "react";
import { Download, MessageSquareText } from "lucide-react";
import { ApiError, requestInvoiceDownload, requestOrderDownload, requestRevision } from "@/lib/api/client";

export function OrderDownloadButton({ orderId }: { orderId: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true); setMessage("");
    try { const link = await requestOrderDownload(orderId); openSecureLink(link.download_url); }
    catch (error) { setMessage(apiMessage(error, "Secure transcript downloads are not connected yet.")); }
    finally { setBusy(false); }
  }
  return <div><button type="button" onClick={download} disabled={busy} className="inline-flex items-center gap-2 rounded-btn border border-line px-3 py-2 text-sm font-bold text-navy hover:bg-cream disabled:opacity-60"><Download className="size-4" />{busy ? "Preparing…" : "Download"}</button>{message && <p role="status" className="mt-2 text-xs text-muted">{message}</p>}</div>;
}

export function InvoiceDownloadButton({ invoiceId }: { invoiceId: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true); setMessage("");
    try { const link = await requestInvoiceDownload(invoiceId); openSecureLink(link.download_url); }
    catch (error) { setMessage(apiMessage(error, "Invoice downloads are not connected yet.")); }
    finally { setBusy(false); }
  }
  return <div className="inline-flex flex-col items-end"><button type="button" onClick={download} disabled={busy} aria-label={`Download invoice ${invoiceId}`} className="inline-grid size-8 place-items-center rounded-btn text-navy hover:bg-cream disabled:opacity-50"><Download className="size-4" /></button>{message && <span role="status" className="max-w-40 text-right text-[10px] leading-4 text-muted">{message}</span>}</div>;
}

export function RevisionRequest({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try { await requestRevision(orderId, message.trim()); setNotice("Your revision request was submitted."); setMessage(""); setOpen(false); }
    catch (error) { setNotice(apiMessage(error, "Revision requests are not connected yet. Your message was not sent.")); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-3"><button type="button" onClick={() => { setOpen((value) => !value); setNotice(""); }} className="inline-flex items-center gap-2 rounded-btn border border-line px-4 py-2.5 text-sm font-bold text-navy hover:bg-cream"><MessageSquareText className="size-4" /> Request a revision</button><button type="button" onClick={() => setNotice("Support messaging will be available when the client service is connected.")} className="inline-flex items-center rounded-btn border border-line px-4 py-2.5 text-sm font-bold text-navy hover:bg-cream">Contact support</button></div>
    {open && <form onSubmit={submit} className="rounded-xl border border-line bg-bg p-4"><label className="block text-sm font-semibold text-navy">Describe the change<textarea required minLength={10} maxLength={2000} rows={4} value={message} onChange={(event) => setMessage(event.target.value)} className="mt-2 w-full rounded-btn border border-line bg-white p-3 text-sm font-normal text-navy outline-none focus:border-violet" placeholder="Tell us which page, timestamp, or speaker needs review." /></label><div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-muted">No confidential details beyond this matter, please.</span><button type="submit" disabled={busy} className="rounded-btn bg-amber px-4 py-2 text-sm font-bold text-navy disabled:opacity-60">{busy ? "Sending…" : "Submit request"}</button></div></form>}
    {notice && <p role="status" className="rounded-lg bg-info-tint px-3 py-2 text-sm text-navy-soft">{notice}</p>}
  </div>;
}

function openSecureLink(value: string) {
  const target = new URL(value, window.location.origin);
  if (target.protocol !== "https:" && target.origin !== window.location.origin) throw new Error("The download link is not secure.");
  window.location.assign(target.href);
}

function apiMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status === 401) return "Sign in to access this file. Authentication is not connected yet.";
  if (error instanceof ApiError && error.status === 404) return fallback;
  if (error instanceof Error && error.message === "The download link is not secure.") return error.message;
  return "We could not complete that request. Please try again later.";
}
