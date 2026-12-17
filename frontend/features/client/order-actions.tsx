"use client";

import { useState, type FormEvent } from "react";
import { CreditCard, Download, LoaderCircle, MessageSquareText } from "lucide-react";
import { ApiError, createOrderCheckout, requestDeliverableDownload, requestInvoiceDownload, requestOrderDownload, requestRevision } from "@/lib/api/client";

export function OrderDownloadButton({ orderId, deliverableId }: { orderId: string; deliverableId?: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true); setMessage("");
    try { const link = deliverableId ? await requestDeliverableDownload(orderId, deliverableId) : await requestOrderDownload(orderId); openSecureLink(link.download_url); }
    catch (error) { setMessage(apiMessage(error, "Secure transcript downloads are not connected yet.")); }
    finally { setBusy(false); }
  }
  return <div><button type="button" onClick={download} disabled={busy} className="inline-flex items-center gap-2 rounded-btn border border-line px-3 py-2 text-sm font-bold text-navy hover:bg-cream disabled:opacity-60"><Download className="size-4" />{busy ? "Preparing…" : "Download"}</button>{message && <p role="status" className="mt-2 text-xs text-muted">{message}</p>}</div>;
}

export function InvoiceDownloadButton({ invoiceId, disabled = false }: { invoiceId: string; disabled?: boolean }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true); setMessage("");
    try { const link = await requestInvoiceDownload(invoiceId); openSecureLink(link.download_url); }
    catch (error) { setMessage(apiMessage(error, "Invoice downloads are not connected yet.")); }
    finally { setBusy(false); }
  }
  return <div className="inline-flex flex-col items-end"><button type="button" onClick={download} disabled={busy || disabled} aria-label={`Download invoice ${invoiceId}`} title={disabled ? "Invoice file is not available yet" : undefined} className="inline-grid size-8 place-items-center rounded-btn text-navy hover:bg-cream disabled:opacity-40"><Download className="size-4" /></button>{message && <span role="status" className="max-w-40 text-right text-[10px] leading-4 text-muted">{message}</span>}</div>;
}

export function CheckoutButton({ orderId, paymentPhase }: { orderId: string; paymentPhase: string }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function checkout() {
    setBusy(true); setNotice("");
    try {
      const success = new URL("/client/payment-return", window.location.origin);
      success.searchParams.set("order_id", orderId);
      success.searchParams.set("result", "success");
      const cancel = new URL("/client/payment-return", window.location.origin);
      cancel.searchParams.set("order_id", orderId);
      cancel.searchParams.set("result", "cancelled");
      const result = await createOrderCheckout(orderId, { success_url: success.href, cancel_url: cancel.href });
      const target = new URL(result.checkout_url, window.location.origin);
      if (target.protocol !== "https:" && target.origin !== window.location.origin) throw new Error("The checkout link is not secure.");
      window.location.assign(target.href);
    } catch (error) {
      setNotice(apiMessage(error, "Checkout is not available yet. No payment was confirmed."));
      setBusy(false);
    }
  }
  return <div><button type="button" onClick={checkout} disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-btn bg-amber px-4 py-2 text-sm font-bold text-navy hover:bg-amber-hover disabled:opacity-50"><CreditCard className="size-4" />{busy ? <><LoaderCircle className="size-4 animate-spin" /> Opening checkout…</> : `Pay ${paymentPhase}`}</button>{notice && <p role="alert" className="mt-2 text-xs leading-5 text-muted">{notice}</p>}</div>;
}

export function RevisionRequest({ orderId, allowed = true }: { orderId: string; allowed?: boolean }) {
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
    <div className="flex flex-wrap gap-3"><button type="button" disabled={!allowed} title={!allowed ? "Revision requests are not available for this order state" : undefined} onClick={() => { setOpen((value) => !value); setNotice(""); }} className="inline-flex items-center gap-2 rounded-btn border border-line px-4 py-2.5 text-sm font-bold text-navy hover:bg-cream disabled:cursor-not-allowed disabled:opacity-50"><MessageSquareText className="size-4" /> Request a revision</button><button type="button" onClick={() => setNotice("Support messaging will be available when the client service is connected.")} className="inline-flex items-center rounded-btn border border-line px-4 py-2.5 text-sm font-bold text-navy hover:bg-cream">Contact support</button></div>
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
  if (error instanceof Error && (error.message === "The download link is not secure." || error.message === "The checkout link is not secure.")) return error.message;
  return "We could not complete that request. Please try again later.";
}
