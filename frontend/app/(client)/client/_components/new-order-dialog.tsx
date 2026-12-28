"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check as CheckIcon, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { acceptedFiles, productionApi, putUpload, uploadMime, type Estimate, type Intake, type Order, type SignedOrderUpload, type UploadKind } from "@/lib/api/production";
import { publicApi } from "@/lib/api/public";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { money, words } from "@/lib/order-labels";
import { lengthLabel, recordingLength } from "@/lib/recording-length";
import { cn } from "@/lib/utils";
import { LocalPreview, PreviewButton } from "@/components/production/file-preview";

const STEPS = ["Your order", "Review"];
const FORMATS = {
  clean: { label: "Plain transcript, easy to read", type: "plain_verbatim", mode: "clean" },
  verbatim: { label: "Plain transcript, word for word", type: "plain_verbatim", mode: "true" },
  texas_ufm: { label: "Texas court (UFM)", type: "texas_ufm", mode: "true" },
  federal: { label: "Federal court", type: "federal", mode: "true" },
} as const;
type FormatKey = keyof typeof FORMATS;
const PROCEEDINGS = ["hearing", "trial", "motion", "deposition", "euo", "sworn_statement"];
const CASE_TYPES = ["civil", "criminal_appeal", "juvenile", "parental_rights", "termination"];
const TURNAROUND = {
  standard: "Standard: 4 to 5 business days", expedited: "Expedited: 2 business days",
  rush: "Rush: 24 hours", same_day: "Same day: up to 8 hours",
};
const MAX_FILE = 5_000_000_000;
/** The server imports the text of a document we work on, up to this size. */
const MAX_WORKING_DOCUMENT = 20_000_000;

/** A date as YYYY-MM-DD in the client's own time zone. */
const day = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const nextDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
const weekday = (date: Date) => date.getDay() !== 0 && date.getDay() !== 6;

function inBusinessDays(count: number) {
  let date = new Date();
  while (count > 0) { date = nextDay(date); if (weekday(date)) count--; }
  return day(date);
}
type Turnaround = keyof typeof TURNAROUND;
/** The date each turnaround delivers by. */
const dateFor = (turnaround: Turnaround) => turnaround === "same_day" ? day(new Date())
  : turnaround === "rush" ? day(nextDay(new Date())) : inBusinessDays(turnaround === "expedited" ? 2 : 5);
/** The slowest turnaround that still meets the chosen date. */
function turnaroundFor(needed: string): Turnaround {
  let date = new Date();
  if (needed <= day(date)) return "same_day";
  let business = 0;
  while (business < 5 && day(date) < needed) { date = nextDay(date); if (weekday(date)) business++; }
  return business >= 5 ? "standard" : business >= 2 ? "expedited" : "rush";
}

type QueuedFile = {
  id: string; file: File; recording: boolean; progress: number;
  status: "selected" | "uploading" | "checking" | "clean" | "failed" | "rejected";
  /** Measured length. Undefined while measuring, null when the browser can't read the file. */
  seconds?: number | null;
  signed?: SignedOrderUpload; signedAt?: number; bytesUploaded?: boolean;
};

const isRecording = (file: File) => /^(audio|video)\//.test(uploadMime(file));

export function NewOrderDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const uploadsRef = useRef<QueuedFile[]>([]);
  const createdRef = useRef<Order | null>(null);
  const session = useResource(() => publicApi.session());
  const [created, setCreated] = useState<Order | null>(null);
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [step, setStep] = useState(0);
  // One at a time, so two recordings never play over each other.
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [format, setFormat] = useState<FormatKey>("clean");
  const [proceeding, setProceeding] = useState("");
  const [caseType, setCaseType] = useState("");
  const [turnaround, setTurnaround] = useState<Turnaround>("standard");
  const [needed, setNeeded] = useState(() => dateFor("standard"));
  const [context, setContext] = useState("");
  const [typedMinutes, setTypedMinutes] = useState("");
  const [correctDocument, setCorrectDocument] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { modal?.close(); document.body.style.overflow = previous; };
  }, []);

  const preview = session.data !== null && !["client", "super_admin"].includes(session.data.role);
  const recordings = files.filter((item) => item.recording);
  const documents = files.filter((item) => !item.recording);
  const measuring = recordings.some((item) => item.seconds === undefined);
  const unreadable = recordings.some((item) => item.seconds === null);
  // Whole seconds per file, the way the server measures them after upload.
  const totalSeconds = unreadable ? Math.round(Number(typedMinutes) * 60)
    : recordings.reduce((sum, item) => sum + Math.max(1, Math.round(item.seconds ?? 0)), 0);
  /** Work on the document itself, rather than keep it as background for the recording. */
  const documentWork = documents.length > 0 && (recordings.length === 0 || correctDocument);
  const court = FORMATS[format].type !== "plain_verbatim";
  const uploadKind = (item: QueuedFile): UploadKind => item.recording ? "recording" : documentWork ? "transcript" : "reference";

  function intake(confidential: boolean): Intake {
    const name = files[0].file.name.replace(/\.[^.]+$/, "").trim();
    return {
      matter_name: name.length > 1 ? name : files[0].file.name,
      reference_notes: context.trim(),
      service: documentWork ? "proofreading" : "transcription",
      transcript_type: FORMATS[format].type,
      verbatim_mode: FORMATS[format].mode,
      proceeding_type: court ? proceeding : "non_court",
      case_type: court ? caseType : "non_court",
      filed_public: false,
      audio_seconds: recordings.length ? totalSeconds : 0,
      file_count: recordings.length,
      speakers: 2,
      audio_quality: "good",
      delivery_tier: turnaround,
      needed_by: needed,
      confidentiality_accepted: confidential,
    };
  }

  function updateFile(id: string, update: Partial<QueuedFile>) {
    uploadsRef.current = uploadsRef.current.map((item) => item.id === id ? { ...item, ...update } : item);
    setFiles(uploadsRef.current);
  }
  function chooseFiles(selected: File[]) {
    setFailure(null);
    try {
      const additions = selected.map((file) => {
        const recording = isRecording(file);
        if (!file.size || file.size > MAX_FILE) throw new Error("Choose files between 1 byte and 5 GB.");
        if (file.name.length > 200) throw new Error("File names must be 200 characters or fewer.");
        return { id: crypto.randomUUID(), file, recording, progress: 0, status: "selected" as const };
      }).filter(({ file }) => !uploadsRef.current.some((item) => item.file.name === file.name
        && item.file.size === file.size && item.file.lastModified === file.lastModified));
      if (uploadsRef.current.length + additions.length > 100) throw new Error("Choose up to 100 files per order.");
      uploadsRef.current = [...uploadsRef.current, ...additions]; setFiles(uploadsRef.current);
      for (const item of additions) {
        if (item.recording) void recordingLength(item.file).then((seconds) => updateFile(item.id, { seconds }));
      }
    } catch (cause) { setFailure(errorMessage(cause)); }
  }

  async function replaceRejected(item: QueuedFile, file: File) {
    if (!createdRef.current || busy) return;
    setBusy(true); setFailure(null);
    try {
      if (!file.size || file.size > MAX_FILE || file.name.length > 200) throw new Error("Choose a file up to 5 GB with a name of 200 characters or fewer.");
      if (item.recording !== isRecording(file)) throw new Error("Choose the same file type as the rejected upload.");
      if (item.signed) await productionApi.removeUpload(createdRef.current.id, item.signed.id);
      updateFile(item.id, { file, status: "selected", progress: 0, signed: undefined, signedAt: undefined, bytesUploaded: false });
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  /** What stops the first step from continuing, or null. */
  function problem(): string | null {
    if (!files.length) return "Choose at least one audio, video, PDF or Word file.";
    if (measuring) return "Still measuring your recordings. Try again in a moment.";
    if (documentWork && documents.length > 1) return "Send one document to correct per order. Place a separate order for each of the others.";
    if (documentWork && documents[0].file.size > MAX_WORKING_DOCUMENT) return "A document to correct can be up to 20 MB. Split it into smaller orders.";
    return null;
  }
  async function review() {
    setFailure(null);
    for (const field of form.current!.querySelectorAll<HTMLInputElement>("input, select, textarea")) if (!field.reportValidity()) return;
    const stop = problem();
    if (stop) return setFailure(stop);
    setEstimate(null);
    setStep(1);
    dialog.current?.scrollTo(0, 0);
    // A price check stores nothing; the terms are accepted by the checkbox on this step.
    try { setEstimate(await productionApi.estimate(intake(true))); }
    catch (cause) { setFailure(errorMessage(cause)); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || preview) return;
    if (step === 0) return void review();
    if (!createdRef.current && !form.current!.reportValidity()) return;
    setBusy(true); setFailure(null);
    let currentFile: string | null = null;
    try {
      if (!createdRef.current) {
        createdRef.current = await productionApi.create(intake(accepted));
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
            signed = await productionApi.startUpload(order.id, item.file, uploadKind(item));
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

  const fileList = (
    <ul className="divide-y divide-line-neutral text-sm text-navy">
      {files.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
        <div className="min-w-0 flex-1"><p className="break-words font-medium">{item.file.name}</p>
          <p className="text-xs text-muted">{(item.file.size / 1_000_000).toFixed(1)} MB{item.recording && ` · ${item.seconds === undefined ? "Measuring length…" : item.seconds === null ? "Length not readable" : lengthLabel(Math.max(1, Math.round(item.seconds)))}`}</p>
          {item.status === "uploading" && <progress aria-label={`Uploading ${item.file.name}`} value={item.progress} max={100} className="mt-1 h-1.5 w-full accent-amber" />}
        </div>
        {item.status !== "selected" && <span className={cn("inline-flex items-center gap-1 text-xs", item.status === "clean" ? "text-success-ink" : item.status === "rejected" || item.status === "failed" ? "text-error" : "text-muted")}>
          {item.status === "clean" && <CheckIcon className="size-3.5" />}
          {item.status === "uploading" ? `${item.progress}%` : item.status === "checking" ? "Checking..." : item.status === "clean" ? "Checked" : item.status === "rejected" ? "Rejected" : "Retry needed"}
        </span>}
        <PreviewButton name={item.file.name} recording={item.recording} open={previewing === item.id} onClick={() => setPreviewing(previewing === item.id ? null : item.id)} />
        {step === 0 && <button type="button" aria-label={`Remove ${item.file.name}`} className="rounded-btn p-2 text-muted hover:text-error"
          onClick={() => { uploadsRef.current = uploadsRef.current.filter((file) => file.id !== item.id); setFiles(uploadsRef.current); }}><Trash2 className="size-4" /></button>}
        {created && item.status === "rejected" && <input type="file" accept={acceptedFiles(item.recording ? "recording" : "reference")} disabled={busy}
          aria-label={`Replace rejected file ${item.file.name}`} className="max-w-48 text-xs"
          onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void replaceRejected(item, file); }} />}
        {previewing === item.id && <LocalPreview file={item.file} />}
      </li>)}
    </ul>
  );

  return (
    <dialog ref={dialog} aria-labelledby="new-order-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
        <h2 id="new-order-title" className="font-display text-xl font-semibold">New order</h2>
        <button type="button" aria-label="Close new order" disabled={busy} onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream disabled:opacity-50"><X className="size-5" /></button>
      </header>
      <div className="p-5">
        <ol className="mb-6 grid grid-cols-2 gap-2" aria-label="Order steps">
          {STEPS.map((name, i) => (
            <li key={name} aria-current={i === step ? "step" : undefined} className={cn("border-t-4 pt-2 text-sm", i < step ? "border-success text-navy" : i === step ? "border-amber font-semibold text-navy" : "border-line text-muted")}>{i + 1}. {name}</li>
          ))}
        </ol>
        {preview && <p role="alert" className="mb-5 rounded-btn border border-amber bg-amber/10 px-4 py-3 text-sm">This account can&apos;t place orders. Sign in with a client account.</p>}
        <form ref={form} onSubmit={submit} noValidate={step === 0} className="space-y-5">
          {step === 0 ? <>
            <div className="space-y-2">
              <label className="block text-sm text-navy">Audio, video, PDF or Word files
                <input type="file" multiple accept={`${acceptedFiles("recording")},${acceptedFiles("reference")}`} className={inputClass}
                  onChange={(event) => { chooseFiles([...(event.target.files ?? [])]); event.target.value = ""; }} />
              </label>
              {files.length ? fileList : <p className="flex items-center gap-2 text-xs text-muted"><Upload className="size-4" />You can choose more than one file.</p>}
            </div>
            {unreadable && <label className="block text-sm text-navy">Total length of your recordings, in minutes
              <input type="number" required min="0.1" max="60000" step="any" value={typedMinutes} onChange={(event) => setTypedMinutes(event.target.value)} className={inputClass} />
              <span className="mt-1 block text-xs text-muted">We couldn&apos;t read the length of every recording.</span>
            </label>}
            {recordings.length > 0 && documents.length > 0 && <label className="block text-sm text-navy">What is the document for?
              <select value={correctDocument ? "correct" : "background"} onChange={(event) => setCorrectDocument(event.target.value === "correct")} className={inputClass}>
                <option value="background">Background to help with the recording</option><option value="correct">A transcript to correct against the recording</option>
              </select>
            </label>}
            <label className="block text-sm text-navy">What is this about?
              <textarea required rows={3} maxLength={5000} value={context} onChange={(event) => setContext(event.target.value)} className={inputClass}
                placeholder="A short explanation, for example: a team meeting with three speakers. Please spell the name Achieng correctly." />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm text-navy sm:col-span-2">Format
                <select value={format} onChange={(event) => setFormat(event.target.value as FormatKey)} className={inputClass}>
                  {Object.entries(FORMATS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label className="block text-sm text-navy">Turnaround
                <select value={turnaround} onChange={(event) => { const chosen = event.target.value as Turnaround; setTurnaround(chosen); setNeeded(dateFor(chosen)); }} className={inputClass}>
                  {Object.entries(TURNAROUND).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label className="block text-sm text-navy">Date needed
                <input type="date" required min={day(new Date())} value={needed} onChange={(event) => { const date = event.target.value; setNeeded(date); if (date) setTurnaround(turnaroundFor(date)); }} className={inputClass} />
              </label>
              {court && <>
                <label className="block text-sm text-navy">Proceeding
                  <select required value={proceeding} onChange={(event) => setProceeding(event.target.value)} className={inputClass}>
                    <option value="">Choose one</option>{PROCEEDINGS.map((p) => <option key={p} value={p}>{p === "euo" ? "Examination under oath" : words(p)}</option>)}
                  </select>
                </label>
                <label className="block text-sm text-navy">Case type
                  <select required value={caseType} onChange={(event) => setCaseType(event.target.value)} className={inputClass}>
                    <option value="">Choose one</option>{CASE_TYPES.map((c) => <option key={c} value={c}>{words(c)}</option>)}
                  </select>
                </label>
              </>}
            </div>
          </> : <>
            {fileList}
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2"><dt className="text-xs text-muted">About</dt><dd className="whitespace-pre-wrap break-words">{context}</dd></div>
              <div><dt className="text-xs text-muted">Format</dt><dd>{FORMATS[format].label}{court && <span className="block text-muted">{proceeding === "euo" ? "Examination under oath" : words(proceeding)}, {words(caseType)}</span>}</dd></div>
              <div><dt className="text-xs text-muted">Date needed</dt><dd>{new Date(`${needed}T00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}<span className="block text-muted">{TURNAROUND[turnaround]}</span></dd></div>
            </dl>
            <div className="rounded-btn bg-cream p-4 text-sm" role="status">
              {estimate?.amount && !estimate.bespoke ? <>
                <p>Price for this order</p><p className="font-display text-3xl font-bold">{money(estimate.amount, estimate.currency)}</p>
              </> : estimate ? <p className="font-semibold">We&apos;ll review your order and send you a quote.</p>
                : <p>{failure ? "The price isn't available right now. You can still place the order." : "Calculating your price…"}</p>}
              <p className="mt-1 text-muted">You pay 50% before we start and 50% when your work is ready.</p>
            </div>
            <label className="flex items-start gap-2 text-sm text-navy"><input type="checkbox" required checked={accepted} disabled={busy || !!created} onChange={(event) => setAccepted(event.target.checked)} className="mt-1" />I accept the confidentiality and data-handling terms</label>
          </>}
          {created && !busy && <p className="text-sm text-navy">Order {created.reference} is saved. Retry to finish any remaining uploads, or <Link href={`/client/orders/${created.id}`} className="font-semibold text-violet">open order details</Link>.</p>}
          {busy && <p role="status" className="text-xs text-muted">{created ? "Uploading and checking files. Keep this window open." : "Saving order..."}</p>}
          <InlineError message={failure} />
          <div className="flex justify-between border-t border-line-neutral pt-5">
            {step === 1 ? <Button type="button" variant="secondary" disabled={busy || !!created} onClick={() => { setFailure(null); setStep(0); }}>Back</Button> : <span />}
            <Button disabled={busy || preview}>{step === 0 ? "Review order" : busy ? "Saving and uploading..." : created ? "Retry uploads" : "Place order"}</Button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
