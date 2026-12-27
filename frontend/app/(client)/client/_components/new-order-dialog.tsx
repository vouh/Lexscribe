"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Check as CheckIcon, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { productionApi, putUpload, uploadMime, type Estimate, type Intake, type Order, type SignedOrderUpload, type UploadKind } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { money, words } from "@/lib/order-labels";
import { lengthLabel, recordingLength } from "@/lib/recording-length";
import { cn } from "@/lib/utils";

const STEPS = ["Matter", "Format", "Recording", "Delivery", "Review"];
const PROCEEDINGS = ["hearing", "trial", "motion", "deposition", "euo", "sworn_statement"];
const FLAGS = ["filed_public", "redacted_copy_required", "heavy_accents", "nda_required", "confidentiality_accepted"];

function readIntake(form: HTMLFormElement): Intake {
  const data = new FormData(form);
  const text = (key: string) => String(data.get(key) ?? "").trim();
  const plain = text("transcript_type") === "plain_verbatim";
  const body = Object.fromEntries(data.entries()) as Intake;
  for (const key of FLAGS) body[key] = data.get(key) === "on";
  return {
    ...body,
    jurisdiction: "Texas",
    certification_required: false,
    audio_seconds: Math.round(Number(text("minutes")) * 60),
    file_count: Number(text("file_count")),
    speakers: Number(text("speakers")),
    timestamp_interval_seconds: Number(text("timestamp_interval_seconds") || 60),
    delivery_formats: data.getAll("delivery_formats"),
    template_options: { caption: text("caption"), parties: text("speaker_names") },
    glossary: text("glossary_text").split("\n").filter((l) => l.trim()).map((line) => {
      const [term, ...note] = line.split("=");
      return { term: term.trim(), expansion: note.join("=").trim() };
    }),
    hard_deadline: text("hard_deadline") ? new Date(text("hard_deadline")).toISOString() : null,
    proceeding_type: plain ? "non_court" : text("proceeding_type"),
    verbatim_mode: plain ? text("verbatim_mode") : "true",
  };
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn("block text-sm text-navy", wide && "md:col-span-2")}>{label}{children}</label>;
}
function Check({ name, label, required, defaultChecked }: { name: string; label: string; required?: boolean; defaultChecked?: boolean }) {
  return <label className="flex items-start gap-2 text-sm text-navy"><input type="checkbox" name={name} required={required} defaultChecked={defaultChecked} className="mt-1" />{label}</label>;
}

type QueuedFile = {
  id: string; file: File; kind: UploadKind; progress: number;
  status: "selected" | "uploading" | "checking" | "clean" | "failed" | "rejected";
  /** Measured length. Undefined while measuring, null when the browser can't read the file. */
  seconds?: number | null;
  signed?: SignedOrderUpload; signedAt?: number; bytesUploaded?: boolean;
};
const acceptedFiles = (kind: UploadKind) => kind === "recording" ? ".mp3,.wav,.m4a,.ogg,.webm,.mp4" : ".pdf,.docx";

export function NewOrderDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const uploadsRef = useRef<QueuedFile[]>([]);
  const createdRef = useRef<Order | null>(null);
  const [created, setCreated] = useState<Order | null>(null);
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [uploadKind, setUploadKind] = useState<UploadKind>("recording");
  const [service, setService] = useState("transcription");
  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { modal?.close(); document.body.style.overflow = previous; };
  }, []);
  const form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [format, setFormat] = useState("texas_ufm");
  const [caseType, setCaseType] = useState("civil");
  const [timestamp, setTimestamp] = useState("off");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const plain = format === "plain_verbatim";
  const recordings = files.filter((item) => item.kind === "recording");
  const recordingCount = recordings.length;
  const measuring = recordings.some((item) => item.seconds === undefined);
  const unreadable = recordings.some((item) => item.seconds === null);
  const measured = recordingCount > 0 && !measuring && !unreadable;
  const [typedMinutes, setTypedMinutes] = useState("");
  // Whole seconds per file, the way the server measures them after upload.
  const totalSeconds = recordings.reduce((sum, item) => sum + Math.max(1, Math.round(item.seconds ?? 0)), 0);
  const minutes = measured ? (totalSeconds / 60).toFixed(2) : typedMinutes;
  const [choices, setChoices] = useState(0);
  const [livePrice, setLivePrice] = useState<Estimate | null>(null);

  /** Keep the estimate current while the client picks files and options. */
  useEffect(() => {
    if ((step !== 2 && step !== 3) || !recordingCount || !(Number(minutes) > 0)) return;
    let current = true;
    const timer = setTimeout(() => {
      productionApi.estimate({ ...readIntake(form.current!), confidentiality_accepted: true })
        .then((price) => { if (current) setLivePrice(price); }, () => { if (current) setLivePrice(null); });
    }, 400);
    return () => { current = false; clearTimeout(timer); };
  }, [step, minutes, recordingCount, choices]);
  const priceShown = (step === 2 || step === 3) && recordingCount > 0 && !measuring && Number(minutes) > 0 ? livePrice : null;

  function updateFile(id: string, update: Partial<QueuedFile>) {
    uploadsRef.current = uploadsRef.current.map((item) => item.id === id ? { ...item, ...update } : item);
    setFiles(uploadsRef.current);
  }
  function chooseFiles(selected: File[]) {
    setFailure(null);
    try {
      for (const file of selected) {
        const mime = uploadMime(file);
        if (!file.size || file.size > 5_000_000_000) throw new Error("Choose files between 1 byte and 5 GB.");
        if (file.name.length > 200) throw new Error("File names must be 200 characters or fewer.");
        if ((uploadKind === "recording") !== (mime.startsWith("audio/") || mime.startsWith("video/"))) {
          throw new Error("Choose audio or video for recordings, and PDF or DOCX for documents.");
        }
      }
      const additions = selected.filter((file) => !uploadsRef.current.some((item) => item.kind === uploadKind
        && item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified))
        .map((file) => ({ id: crypto.randomUUID(), file, kind: uploadKind, progress: 0, status: "selected" as const }));
      if (uploadsRef.current.length + additions.length > 100) throw new Error("Choose up to 100 files per order.");
      uploadsRef.current = [...uploadsRef.current, ...additions]; setFiles(uploadsRef.current);
      for (const item of additions) {
        if (item.kind === "recording") void recordingLength(item.file).then((seconds) => updateFile(item.id, { seconds }));
      }
    } catch (cause) { setFailure(errorMessage(cause)); }
  }

  async function replaceRejected(item: QueuedFile, file: File) {
    if (!createdRef.current || busy) return;
    setBusy(true); setFailure(null);
    try {
      const mime = uploadMime(file);
      if (!file.size || file.size > 5_000_000_000 || file.name.length > 200) throw new Error("Choose a file up to 5 GB with a name of 200 characters or fewer.");
      if ((item.kind === "recording") !== (mime.startsWith("audio/") || mime.startsWith("video/"))) throw new Error("Choose the same file type as the rejected upload.");
      if (item.signed) await productionApi.removeUpload(createdRef.current.id, item.signed.id);
      updateFile(item.id, { file, status: "selected", progress: 0, signed: undefined, signedAt: undefined, bytesUploaded: false });
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  const fileQueue = <ul className="divide-y divide-line-neutral text-sm text-navy">
    {files.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1"><p className="break-words font-medium">{item.file.name}</p>
        <p className="text-xs text-muted">{words(item.kind)} · {(item.file.size / 1_000_000).toFixed(1)} MB{item.kind === "recording" && ` · ${item.seconds === undefined ? "Measuring length…" : item.seconds === null ? "Length not readable" : lengthLabel(Math.max(1, Math.round(item.seconds)))}`}</p>
        {item.status === "uploading" && <progress aria-label={`Uploading ${item.file.name}`} value={item.progress} max={100} className="mt-1 h-1.5 w-full accent-amber" />}
      </div>
      <span className={`inline-flex items-center gap-1 text-xs ${item.status === "clean" ? "text-success-ink" : item.status === "rejected" || item.status === "failed" ? "text-error" : "text-muted"}`}>
        {item.status === "clean" && <CheckIcon className="size-3.5" />}
        {item.status === "selected" ? "Ready" : item.status === "uploading" ? `${item.progress}%` : item.status === "checking" ? "Checking..." : item.status === "clean" ? "Checked" : item.status === "rejected" ? "Rejected" : "Retry needed"}
      </span>
      {!created && <button type="button" disabled={busy} aria-label={`Remove ${item.file.name}`} className="rounded-btn p-2 text-muted hover:text-error"
        onClick={() => { uploadsRef.current = uploadsRef.current.filter((file) => file.id !== item.id); setFiles(uploadsRef.current); }}><Trash2 className="size-4" /></button>}
      {created && item.status === "rejected" && <input type="file" accept={acceptedFiles(item.kind)} disabled={busy}
        aria-label={`Replace rejected file ${item.file.name}`} className="max-w-48 text-xs"
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void replaceRejected(item, file); }} />}
    </li>)}
  </ul>;

  /** Every step stays mounted, so only the visible step's fields are checked before moving on. */
  function stepIsValid() {
    const fields = form.current!.querySelectorAll<HTMLInputElement>(`[data-step="${step}"] :is(input, select, textarea)`);
    for (const field of fields) if (!field.reportValidity()) return false;
    if (step === 2 && !recordingCount) { setFailure("Choose at least one recording."); return false; }
    if (step === 2 && measuring) { setFailure("Still measuring your recordings. Try again in a moment."); return false; }
    if (step === 2 && service === "proofreading" && !files.some((file) => file.kind === "transcript")) {
      setFailure("Choose the transcript to proofread as well as its recording."); return false;
    }
    if (step === 3 && !new FormData(form.current!).has("delivery_formats")) { setFailure("Choose at least one file format."); return false; }
    return true;
  }
  async function next() {
    setFailure(null);
    if (!stepIsValid()) return;
    const target = step + 1;
    setStep(target);
    if (target !== STEPS.length - 1) return;
    setEstimate(null);
    try {
      // A price check stores nothing; the terms are accepted by the checkbox on this last step.
      setEstimate(await productionApi.estimate({ ...readIntake(form.current!), confidentiality_accepted: true }));
    } catch (e) { setFailure(errorMessage(e)); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step < STEPS.length - 1) return void next();
    if (!createdRef.current && !stepIsValid()) return;
    setBusy(true); setFailure(null);
    let currentFile: string | null = null;
    try {
      if (!createdRef.current) {
        createdRef.current = await productionApi.create(readIntake(form.current!));
        setCreated(createdRef.current);
      }
      const order = createdRef.current;
      for (const item of uploadsRef.current) {
        if (item.status === "clean") continue;
        currentFile = item.id;
        if (item.status === "rejected") { currentFile = null; continue; }
        let signed = item.signed;
        if (!item.bytesUploaded) {
          updateFile(item.id, { status: "uploading" });
          if (signed && Date.now() - (item.signedAt ?? 0) > 600_000) {
            await productionApi.removeUpload(order.id, signed.id);
            updateFile(item.id, { signed: undefined });
            signed = undefined;
          }
          if (!signed) {
            signed = await productionApi.startUpload(order.id, item.file, item.kind);
            updateFile(item.id, { signed, signedAt: Date.now() });
          }
          await putUpload(signed.url, signed.headers, item.file, (progress) => updateFile(item.id, { progress }));
          updateFile(item.id, { bytesUploaded: true, progress: 100 });
        }
        updateFile(item.id, { status: "checking" });
        const checked = await productionApi.verifyUpload(order.id, signed!.id);
        if (checked.scan_status !== "clean") {
          updateFile(item.id, { status: "rejected" });
          currentFile = null;
          continue;
        }
        updateFile(item.id, { status: "clean" });
        currentFile = null;
      }
      if (uploadsRef.current.some((item) => item.status === "rejected")) {
        throw new Error("A file failed its security check. Choose a clean replacement below, then retry. Your other uploads are saved.");
      }
      onCreated();
    } catch (cause) {
      if (currentFile && uploadsRef.current.find((item) => item.id === currentFile)?.status !== "rejected") {
        updateFile(currentFile, { status: "failed" });
      }
      setFailure(errorMessage(cause));
    } finally { setBusy(false); }
  }

  const input = (name: string, label: string, props: React.ComponentProps<"input"> = {}) => <Field label={label}><input name={name} className={inputClass} {...props} /></Field>;
  const panel = (index: number, title: string, children: ReactNode) => (
    <section data-step={index} className={step === index ? "space-y-4" : "hidden"} aria-label={title}>
      {children}
    </section>
  );

  return (
    <dialog ref={dialog} aria-labelledby="new-order-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
        <h2 id="new-order-title" className="font-display text-xl font-semibold">New order</h2>
        <button type="button" aria-label="Close new order" disabled={busy} onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream disabled:opacity-50"><X className="size-5" /></button>
      </header>
      <div className="p-5">
      <ol className="mb-6 grid grid-cols-5 gap-2" aria-label="Order steps">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} className={cn("border-t-4 pt-2 text-xs sm:text-sm", i < step ? "border-success text-navy" : i === step ? "border-amber font-semibold text-navy" : "border-line text-muted")}>{name}</li>
        ))}
      </ol>
      <form ref={form} onSubmit={submit} onChange={() => setChoices((count) => count + 1)} noValidate className="space-y-5">
        <fieldset disabled={busy || !!created} className="min-w-0 space-y-5">
        {panel(0, "Who is this order for?", <div className="grid gap-4 md:grid-cols-2">
          {input("client_name", "Your name", { required: true, minLength: 2, autoComplete: "name" })}
          {input("firm", "Firm (optional)", { autoComplete: "organization" })}
          {input("contact_email", "Contact email", { required: true, type: "email", autoComplete: "email" })}
          {input("billing_contact", "Billing contact", { required: true, minLength: 2 })}
          {input("matter_name", "Matter name", { required: true, minLength: 2 })}
          {input("cause_number", "Cause number (optional)")}
          {input("court", "Court (optional)")}
          {input("county", "Texas county (optional)")}
        </div>)}

        {panel(1, "What do you need?", <div className="grid gap-4 md:grid-cols-2">
          <Field label="Service"><select name="service" value={service} onChange={(event) => setService(event.target.value)} className={inputClass}><option value="transcription">Transcription</option><option value="proofreading">Proofreading (we review and quote)</option></select></Field>
          <Field label="Transcript format"><select name="transcript_type" value={format} onChange={(e) => setFormat(e.target.value)} className={inputClass}><option value="texas_ufm">Texas UFM</option><option value="federal">Federal</option><option value="plain_verbatim">Plain verbatim</option></select></Field>
          {plain ? (
            <Field label="Verbatim style"><select name="verbatim_mode" className={inputClass}><option value="true">True verbatim: every word and sound</option><option value="clean">Clean verbatim: fillers removed</option></select></Field>
          ) : (
            <Field label="Proceeding"><select name="proceeding_type" defaultValue="deposition" className={inputClass}>{PROCEEDINGS.map((p) => <option key={p} value={p}>{p === "euo" ? "Examination under oath" : words(p)}</option>)}</select></Field>
          )}
          <Field label="Case type"><select name="case_type" value={caseType} onChange={(e) => setCaseType(e.target.value)} className={inputClass}>{["civil", "criminal_appeal", "juvenile", "termination", "non_court"].map((c) => <option key={c} value={c}>{words(c)}</option>)}</select></Field>
          {["juvenile", "termination"].includes(caseType) && <p className="text-sm text-muted md:col-span-2">Protected names will use approved initials from the start.</p>}
          {input("redaction_decision_maker", "Attorney or person who approves redactions", { required: true, minLength: 2 })}
          {input("standing_protection", "Standing protection instructions (optional)")}
          <div className="space-y-2 md:col-span-2"><Check name="filed_public" label="This transcript may be filed or made public" /><Check name="redacted_copy_required" label="Also prepare a redacted copy (we review and quote)" /></div>
        </div>)}

        {panel(2, "Tell us about the recording", <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-btn border border-line p-3 md:col-span-2">
            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <Field label="File type"><select value={uploadKind} onChange={(event) => setUploadKind(event.target.value as UploadKind)} className={inputClass}>
                <option value="recording">Recording</option><option value="transcript">Transcript to proofread</option><option value="reference">Reference document</option>
              </select></Field>
              <Field label={uploadKind === "recording" ? "Recordings" : "PDF or DOCX files"}>
                <input type="file" multiple accept={acceptedFiles(uploadKind)} className={inputClass}
                  onChange={(event) => { chooseFiles([...(event.target.files ?? [])]); event.target.value = ""; }} />
              </Field>
            </div>
            {fileQueue}
            {!files.length && <p className="flex items-center gap-2 text-xs text-muted"><Upload className="size-4" />Choose your files to include them in this order.</p>}
          </div>
          <Field label="Total length in minutes">
            <input name="minutes" type="number" required min={measured ? "0.01" : "0.1"} max="60000" step="any" value={minutes} readOnly={measured}
              onChange={(event) => setTypedMinutes(event.target.value)} aria-describedby="length-note" className={cn(inputClass, measured && "opacity-80")} />
            <span id="length-note" className="mt-1 block text-xs text-muted">
              {measuring ? "Measuring your recordings…" : measured ? `Measured from your ${recordingCount === 1 ? "recording" : `${recordingCount} recordings`}: ${lengthLabel(totalSeconds)}`
                : unreadable ? "We couldn't read the length of every recording. Enter the total yourself." : "Filled in when you choose your recordings."}
            </span>
          </Field>
          <input type="hidden" name="file_count" value={recordingCount} />
          {input("speakers", "Number of speakers", { required: true, type: "number", min: 1, max: 100, defaultValue: 2 })}
          <Field label="Audio quality"><select name="audio_quality" className={inputClass}><option value="good">Good</option><option value="poor">Poor or inconsistent</option></select></Field>
          {input("language", "Language", { required: true, minLength: 2, defaultValue: "English" })}
          {input("interpreter", "Interpreter (optional)")}
          <Field wide label="Speaker names and roles (optional)"><input name="speaker_names" placeholder="Jane Doe, witness; John Roe, counsel for plaintiff" className={inputClass} /></Field>
          <Field wide label="Names and terms, one per line as term = note (optional)"><textarea name="glossary_text" rows={3} className={inputClass} /></Field>
          <div className="md:col-span-2"><Check name="heavy_accents" label="Speakers have heavy accents" /></div>
        </div>)}

        {panel(3, "How should we deliver it?", <div className="grid gap-4 md:grid-cols-2">
          <Field label="Turnaround"><select name="delivery_tier" className={inputClass}><option value="standard">Standard: 4 to 5 business days</option><option value="expedited">Expedited: 2 business days</option><option value="rush">Rush: 24 hours</option><option value="same_day">Same day: up to 8 hours</option></select></Field>
          {input("hard_deadline", "Fixed deadline (optional, we review and quote)", { type: "datetime-local" })}
          <Field label="Timestamps"><select name="timestamp_mode" value={timestamp} onChange={(e) => setTimestamp(e.target.value)} className={inputClass}><option value="off">None</option><option value="periodic">At regular intervals</option><option value="speaker_change">At each speaker change</option></select></Field>
          {timestamp === "periodic" && input("timestamp_interval_seconds", "Interval in seconds", { required: true, type: "number", min: 1, max: 3600, defaultValue: 60 })}
          {input("caption", "Preferred caption (optional)")}
          {input("exhibit_handling", "Exhibit instructions (optional)")}
          {input("multi_volume", "Volume instructions (optional, we review and quote)")}
          <Field wide label="Anything else we should know? (optional)"><textarea name="reference_notes" rows={3} className={inputClass} /></Field>
          <fieldset className="flex gap-5 text-sm text-navy"><legend className="mb-1">File formats</legend>{["pdf", "docx"].map((f) => <label key={f} className="flex items-center gap-2"><input type="checkbox" name="delivery_formats" value={f} defaultChecked />{f.toUpperCase()}</label>)}</fieldset>
        </div>)}

        {panel(4, "Review and confirm", <>
          <div className="rounded-btn bg-cream p-5 text-navy" role="status">
            {estimate?.amount && !estimate.bespoke ? <>
              <p className="text-sm">Price for this order</p><p className="font-display text-3xl font-bold">{money(estimate.amount, estimate.currency)}</p>
              <ul className="mt-3 text-sm">{estimate.items?.map((i) => <li key={i.label} className="flex justify-between"><span>{i.label}</span><span className="tabular-nums">{money(i.rate)} per minute</span></li>)}</ul>
            </> : estimate ? <><p className="font-semibold">We&apos;ll review this order and send you a quote.</p><p className="mt-1 text-sm">{estimate.reason}</p></>
              : <p className="text-sm">{failure ? "The price isn't available right now. You can still place the order." : "Calculating your price…"}</p>}
          </div>
          <p className="text-sm text-muted">Nothing is charged until you accept the quote. We deliver unsigned reference transcripts.</p>
          <div className="space-y-2">
            <Check name="nda_required" label="Require a confidentiality agreement for everyone on this order" defaultChecked />
            <Check name="confidentiality_accepted" required label="I accept the confidentiality and data-handling terms" />
          </div>
        </>)}

        </fieldset>
        {priceShown && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-btn border border-amber bg-amber/10 px-4 py-3 text-navy">
            {priceShown.amount && !priceShown.bespoke ? <>
              <span className="text-sm">Estimated cost<span className="block text-xs text-muted">{money(priceShown.rate_per_minute ?? 0)} per minute, with your choices so far</span></span>
              <strong className="font-display text-2xl tabular-nums">{money(priceShown.amount, priceShown.currency)}</strong>
            </> : <span className="text-sm">We&apos;ll review this order and send you a quote.</span>}
          </div>
        )}
        {step === STEPS.length - 1 && fileQueue}
        {created && !busy && <p className="text-sm text-navy">Order {created.reference} is saved. Retry to finish any remaining uploads, or <Link href={`/client/orders/${created.id}`} className="font-semibold text-violet">open order details</Link>.</p>}
        {busy && <p role="status" className="text-xs text-muted">{created ? "Uploading and checking files. Keep this window open." : "Saving order..."}</p>}
        <InlineError message={failure} />
        <div className="flex justify-between border-t border-line-neutral pt-5">
          <Button type="button" variant="secondary" disabled={step === 0 || busy || !!created} onClick={() => { setFailure(null); setStep(step - 1); }}>Back</Button>
          <Button disabled={busy}>{step < STEPS.length - 1 ? "Continue" : busy ? "Saving and uploading..." : created ? "Retry uploads" : "Place order"}</Button>
        </div>
      </form>
      </div>
    </dialog>
  );
}
