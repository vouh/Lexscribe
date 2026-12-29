"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Trash2, Upload } from "lucide-react";
import { LocalPreview, PreviewButton } from "@/components/production/file-preview";
import { inputClass } from "@/components/ui/data-table";
import { checkFields, LAST_STEP, OrderStepsFooter, OrderStepsModal } from "@/components/ui/order-steps";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import type { AdminTask, ManagedUser } from "@/lib/api/admin";
import { api } from "@/lib/api/client";
import { acceptedFiles, putSignedUpload, uploadMime, type UploadKind } from "@/lib/api/production";
import type { CaseType, ClearanceLevel, DeliveryTier, TemplateOptions, TranscriptType } from "@/lib/api/worker-types";
import { words } from "@/lib/order-labels";
import { lengthLabel } from "@/lib/recording-length";
import { caseTypeLabel, taskType, tierLabel, transcriptTypeLabel } from "@/lib/worker-labels";

const field = `${inputClass} disabled:opacity-60`;
const label = "block text-sm text-navy";
const grid = "grid gap-4 sm:grid-cols-2";
const section = "border-t border-line-neutral pt-5 first:border-t-0 first:pt-0";
const proceedingLabel = (value: string) => value === "euo" ? "Examination under oath" : value === "non_court" ? "Not a court matter" : words(value);
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

type Glossary = { term: string; expansion: string; category: string };
type FileRow = {
  key: string;
  file: File;
  kind: UploadKind;
  mediaId?: string;
  uploaded?: boolean;
  clean?: boolean;
  duration?: number;
  status?: string;
};
type Options = {
  clients: { id: string; full_name: string; email: string }[];
  format_profiles: Record<string, { label: string; verbatim_mode: string; lines_per_page: number; guidance: string[] }>;
};

function defaultDue() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

const inFuture = (value: string) => new Date(value).getTime() > Date.now();

function errorText(e: unknown) {
  if (!(e instanceof Error)) return "Could not publish the task.";
  try {
    const body = JSON.parse(e.message);
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) {
      return body.detail.map((d: { msg?: string; loc?: string[] }) =>
        `${d.loc?.slice(1).join(" ") || "Field"}: ${d.msg || "Invalid value"}`).join("; ");
    }
  } catch { /* Use the original message for non-JSON errors. */ }
  return e.message;
}

function readDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const media = document.createElement("audio");
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (value?: number) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      media.removeAttribute("src");
      media.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish(), 10000);
    media.preload = "metadata";
    media.onloadedmetadata = () => finish(Number.isFinite(media.duration) ? Math.max(1, Math.round(media.duration)) : undefined);
    media.onerror = () => finish();
    media.src = url;
  });
}

export function NewTaskForm({
  workers,
  open,
  onClose,
  onPublished,
}: {
  workers: ManagedUser[];
  open: boolean;
  onClose: () => void;
  onPublished: (task: AdminTask) => void;
}) {
  const [options, setOptions] = useState<Options | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState("");
  const [role, setRole] = useState<"transcriber" | "proofreader">("transcriber");
  const [workerId, setWorkerId] = useState("");
  const [due, setDue] = useState(defaultDue);
  const [pay, setPay] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [format, setFormat] = useState<TranscriptType>("texas_ufm");
  const [caseType, setCaseType] = useState<CaseType>("civil");
  const [proceeding, setProceeding] = useState("hearing");
  const [verbatim, setVerbatim] = useState<"true" | "clean">("true");
  const [delivery, setDelivery] = useState<DeliveryTier>("standard");
  const [timestamps, setTimestamps] = useState<"off" | "periodic" | "speaker_change">("speaker_change");
  const [interval, setInterval] = useState(60);
  const [ai, setAi] = useState(false);
  const [externalAi, setExternalAi] = useState(false);
  const [maxAiRuns, setMaxAiRuns] = useState(3);
  const [redacted,setRedacted]=useState(false),[categories,setCategories]=useState<string[]>([]),[certification,setCertification]=useState(false),[assignmentReason,setAssignmentReason]=useState("");
  const [sensitive, setSensitive] = useState(false);
  const [clearance, setClearance] = useState<ClearanceLevel>("confidential");
  const [protect, setProtect] = useState(false);
  const [identities, setIdentities] = useState("");
  const [identitiesConfirmed, setIdentitiesConfirmed] = useState(false);
  const [template, setTemplate] = useState<TemplateOptions>({});
  const [glossary, setGlossary] = useState<Glossary[]>([]);
  const [term, setTerm] = useState<Glossary>({ term: "", expansion: "", category: "name" });
  const [files, setFiles] = useState<FileRow[]>([]);
  const filesRef = useRef<FileRow[]>([]);
  const draftRef = useRef<string | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let cancelled = false;
    api<Options>("/admin/task-drafts/options")
      .then((data) => { if (!cancelled) { setOptions(data); setError(null); } })
      .catch((e) => { if (!cancelled) setError(errorText(e)); });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  function changeFiles(next: FileRow[]) {
    filesRef.current = next;
    setFiles(next);
  }
  function updateFile(key: string, patch: Partial<FileRow>) {
    changeFiles(filesRef.current.map((f) => f.key === key ? { ...f, ...patch } : f));
  }

  const restricted = ["juvenile", "parental_rights", "termination"].includes(caseType);
  const protectedCase = protect || restricted;
  const effectiveClearance: ClearanceLevel = restricted ? "restricted"
    : sensitive && clearance === "standard" ? "confidential" : clearance;
  const profile = options?.format_profiles[`${format}:${verbatim}`];
  const assignable = workers.filter((w) => w.skills.includes(role === "transcriber" ? "transcription" : "proofreading"));
  const recordings = files.filter((f) => f.kind === "recording");
  const duration = recordings.reduce((sum, f) => sum + (f.duration ?? 0), 0);
  const unknownDuration = recordings.some((f) => f.duration === undefined);

  function addFiles(list: File[]) {
    try {
      const added = list.map((file) => {
        if (!file.size) throw new Error(`${file.name} is empty.`);
        if (file.name.length > 200) throw new Error("File names must be 200 characters or fewer.");
        const recording = /^(audio|video)\//.test(uploadMime(file));
        return { key: crypto.randomUUID(), file, kind: (recording ? "recording" : "reference") as UploadKind };
      });
      const documents = added.filter((row) => row.kind === "reference");
      // One document sent for proofreading is the transcript to proofread. It can be changed in the list.
      if (role === "proofreader" && documents.length === 1 && !filesRef.current.some((f) => f.kind === "transcript")) documents[0].kind = "transcript";
      if (filesRef.current.length + added.length > 100) throw new Error("Upload up to 100 files per task.");
      changeFiles([...filesRef.current, ...added]);
      setError(null);
      for (const row of added) {
        if (row.kind !== "recording") continue;
        void readDuration(row.file).then((value) => {
          const current = filesRef.current.find((f) => f.key === row.key);
          if (current && !current.clean && value !== undefined) updateFile(row.key, { duration: value });
        });
      }
    } catch (e) { setError(errorText(e)); }
  }

  async function removeFile(row: FileRow) {
    setBusy(true);
    try {
      if (row.mediaId && draftRef.current) {
        await api(`/admin/task-drafts/${draftRef.current}/uploads/${row.mediaId}`, { method: "DELETE" });
      }
      changeFiles(filesRef.current.filter((f) => f.key !== row.key));
      setError(null);
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  async function changeDocumentKind(row: FileRow, kind: UploadKind) {
    if (kind === "transcript" && filesRef.current.some((f) => f.key !== row.key && f.kind === "transcript")) {
      setError("Upload one source transcript for proofreading.");
      return;
    }
    setBusy(true);
    try {
      if (row.mediaId && draftRef.current) {
        await api(`/admin/task-drafts/${draftRef.current}/uploads/${row.mediaId}`, { method: "DELETE" });
      }
      updateFile(row.key, { kind, mediaId: undefined, uploaded: false, clean: false, status: undefined });
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  function addTerm() {
    const value = term.term.trim();
    if (!value) return;
    if (glossary.some((g) => g.term === value)) {
      setError("This glossary term has already been added.");
      return;
    }
    setGlossary((rows) => [...rows, { ...term, term: value, expansion: term.expansion.trim() }]);
    setTerm({ term: "", expansion: "", category: term.category });
    setError(null);
  }

  async function discardDraft() {
    setBusy(true);
    try {
      if (draftRef.current) await api(`/admin/task-drafts/${draftRef.current}`, { method: "DELETE" });
      draftRef.current = null;
      setHasDraft(false);
      changeFiles(filesRef.current.map((f) => ({ key: f.key, file: f.file, kind: f.kind, duration: f.duration })));
      setError(null);
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  /** What the Files step needs. Throws the message to show. */
  function checkFiles() {
    if (!name.trim()) throw new Error("Enter the name of the task.");
    if (!clientId) throw new Error("Choose a client or LexScribe.");
    if (!recordings.length) throw new Error("Upload at least one recording.");
    const sources = files.filter((f) => f.kind === "transcript").length;
    if (role === "proofreader" && sources !== 1) throw new Error("Upload one source transcript for proofreading.");
    if (role === "transcriber" && sources) {
      throw new Error("Change the source transcript to a reference document, or choose Proofreading as the task type.");
    }
  }

  /** What the Details step needs. Throws the message to show. */
  function checkDetails() {
    if (!inFuture(due)) throw new Error("Choose a due date and time in the future.");
    const entries = [...glossary];
    if (term.term.trim()) entries.push({ ...term, term: term.term.trim(), expansion: term.expansion.trim() });
    if (new Set(entries.map((g) => g.term)).size !== entries.length) throw new Error("Each glossary term must be unique.");
    let protectedIdentities: Record<string, string> | null = null;
    if (protectedCase) {
      if (!identitiesConfirmed) throw new Error("Confirm the protected names and initials.");
      protectedIdentities = {};
      for (const line of identities.split("\n").filter((s) => s.trim())) {
        const split = line.lastIndexOf("=");
        if (split < 1 || !line.slice(split + 1).trim()) throw new Error("Use one Full Name = Initials entry per line.");
        protectedIdentities[line.slice(0, split).trim()] = line.slice(split + 1).trim();
      }
    }
    return { entries, protectedIdentities };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!checkFields(form.current)) return;
    if (step < LAST_STEP) {
      try {
        if (step === 0) checkFiles(); else checkDetails();
        setStep(step + 1);
      } catch (e) { setError(errorText(e)); }
      return;
    }
    setBusy(true);
    try {
      checkFiles();
      const { entries, protectedIdentities } = checkDetails();

      const body = {
        name: name.trim(),
        client_id: clientId === "lexscribe" ? null : clientId,
        company_owned: clientId === "lexscribe",
        role,
        transcript_type: format,
        case_type: caseType,
        proceeding_type: proceeding,
        delivery_tier: delivery,
        verbatim_mode: verbatim,
        timestamp_mode: timestamps,
        timestamp_interval_seconds: interval,
        certification_required:format!=="plain_verbatim"&&certification,
        redacted_copy_required:redacted,
        redaction_categories:categories,
        redaction_policy_approved:redacted&&categories.length>0,
        ai_authorized: ai,
        external_ai_authorized: ai && externalAi,
        max_ai_runs: maxAiRuns,
        contains_sensitive: sensitive,
        required_clearance: effectiveClearance,
        protect_identities: protect,
        protected_identities: protectedIdentities,
        template_options: template,
        glossary: entries.map((g) => ({ term: g.term, expansion: g.expansion || null, category: g.category })),
      };

      setProgress("Saving task details…");
      if (draftRef.current) {
        await api(`/admin/task-drafts/${draftRef.current}`, json("PUT", body));
      } else {
        const draft = await api<{ id: string }>("/admin/task-drafts", json("POST", body));
        draftRef.current = draft.id;
        setHasDraft(true);
      }
      const id = draftRef.current;
      for (const initial of [...filesRef.current]) {
        let row = filesRef.current.find((f) => f.key === initial.key)!;
        if (row.clean) continue;
        if (!row.uploaded) {
          if (row.mediaId) {
            await api(`/admin/task-drafts/${id}/uploads/${row.mediaId}`, { method: "DELETE" });
            updateFile(row.key, { mediaId: undefined });
          }
          setProgress(`Uploading ${row.file.name}…`);
          const signed = await api<{ id: string; url: string; headers: Record<string, string> }>(
            `/admin/task-drafts/${id}/uploads`,
            json("POST", { filename: row.file.name, mime_type: uploadMime(row.file), size_bytes: row.file.size, kind: row.kind }),
          );
          updateFile(row.key, { mediaId: signed.id, status: "Uploading" });
          await putSignedUpload(id, signed, row.file, (percent) => {
            updateFile(row.key, { status: `Uploading ${percent}%` });
          }, `/admin/task-drafts/${id}/uploads`);
          updateFile(row.key, { uploaded: true });
          row = filesRef.current.find((f) => f.key === row.key)!;
        }
        setProgress(`Scanning ${row.file.name}…`);
        updateFile(row.key, { status: "Scanning" });
        const result = await api<{ scan_status: string; duration_seconds?: number }>(
          `/admin/task-drafts/${id}/uploads/${row.mediaId}/complete`, { method: "POST" },
        );
        if (result.scan_status !== "clean") {
          updateFile(row.key, { status: "Failed security scan" });
          throw new Error(`${row.file.name} did not pass the security scan. Go back to Files, remove it and choose another.`);
        }
        updateFile(row.key, {
          clean: true,
          status: "Uploaded and scanned",
          ...(result.duration_seconds ? { duration: result.duration_seconds } : {}),
        });
      }
      setProgress("Creating task…");
      const task = await api<AdminTask>(`/admin/task-drafts/${id}/publish`, json("POST", {
        due_at: new Date(due).toISOString(),
        worker_id: workerId || null,
        estimated_pay: Number(pay),
        pay_currency: currency.toUpperCase(),
        override_reason:assignmentReason,
      }));
      draftRef.current = null;
      setHasDraft(false);
      onPublished(task);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setProgress("");
      setBusy(false);
    }
  }

  const client = options?.clients.find((c) => c.id === clientId);
  const worker = workers.find((w) => w.id === workerId);
  const terms = glossary.length + (term.term.trim() ? 1 : 0);
  const summary: [string, string, string?][] = [
    ["Task", name.trim(), taskType(role)],
    ["Client / owner", clientId === "lexscribe" ? "LexScribe" : client?.full_name ?? "", client?.email],
    ["Format", transcriptTypeLabel[format], `${proceedingLabel(proceeding)}, ${caseTypeLabel[caseType]}`],
    ["Transcript style", verbatim === "clean" ? "Clean verbatim" : "True verbatim", `Timestamps: ${timestamps === "off" ? "not required" : timestamps === "periodic" ? `every ${interval} seconds` : "speaker change"}`],
    ["Due", due ? new Date(due).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "", tierLabel[delivery]],
    ["Assigned to", worker?.full_name ?? "Open for eligible experts"],
    ["Estimated pay", `${pay} ${currency}`],
    ["AI draft", ai ? "Authorized by client" : "Not authorized", ai ? (externalAi ? "External AI allowed" : "Self-hosted only") : undefined],
    ["Expert clearance", words(effectiveClearance), [sensitive && "Sensitive information", protectedCase && "Protected initials"].filter(Boolean).join(", ") || undefined],
    ["Matter glossary", terms ? `${terms} ${terms === 1 ? "term" : "terms"}` : "None"],
  ];

  const fileList = <div>
    <ul className="divide-y divide-line-neutral text-sm text-navy">
      {files.map((row) => {
        const recording = row.kind === "recording";
        return <li key={row.key} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1"><p className="break-words font-medium">{row.file.name}</p>
            <p className="text-xs text-muted">
              {(row.file.size / 1_000_000).toFixed(1)} MB
              {row.duration !== undefined && ` · ${lengthLabel(row.duration)}`}
              {!recording && step > 0 && ` · ${row.kind === "transcript" ? "Source transcript" : "Reference document"}`}
              {row.status && ` · ${row.status}`}
            </p>
          </div>
          {!recording && step === 0 && <select aria-label={`Document type for ${row.file.name}`} value={row.kind}
            onChange={(e) => void changeDocumentKind(row, e.target.value as UploadKind)}
            className="rounded-btn border border-line bg-surface px-2 py-1.5 text-sm">
            <option value="reference">Reference document</option>
            {(role === "proofreader" || row.kind === "transcript") && <option value="transcript">Source transcript</option>}
          </select>}
          <PreviewButton name={row.file.name} recording={recording} open={previewing === row.key} onClick={() => setPreviewing(previewing === row.key ? null : row.key)} />
          {step === 0 && <button type="button" aria-label={`Remove ${row.file.name}`} onClick={() => void removeFile(row)}
            className="rounded-btn p-2 text-muted hover:text-error"><Trash2 className="size-4" /></button>}
          {previewing === row.key && <LocalPreview file={row.file} />}
        </li>;
      })}
    </ul>
    {recordings.length > 0 && <p className="text-xs text-muted">Recording length: {lengthLabel(duration)}{unknownDuration && " (the rest is measured after upload)"}</p>}
  </div>;

  return (
    <OrderStepsModal title="Add task" step={step} open={open} busy={busy} onClose={onClose}>
      <form ref={form} onSubmit={submit} noValidate className="space-y-5">
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          {step === 0 ? <>
            <div className={grid}>
            <label className={`${label} sm:col-span-2`}>
              Task name
              <input required maxLength={300} value={name} onChange={(e) => setName(e.target.value)} className={field} placeholder="e.g. Civil deposition excerpt" />
            </label>
            <label className={`${label} sm:col-span-2`}>
              Client / owner
              <select required value={clientId} onChange={(e) => setClientId(e.target.value)} className={field}>
                <option value="">{options ? "Choose a client or LexScribe" : "Loading…"}</option>
                <option value="lexscribe">LexScribe</option>
                {options?.clients.map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.email}</option>)}
              </select>
            </label>
            <label className={label}>
              Task type
              <select value={role} onChange={(e) => { setRole(e.target.value as typeof role); setWorkerId(""); }} className={field}>
                <option value="transcriber">Transcription</option>
                <option value="proofreader">Proofreading</option>
              </select>
            </label>
            </div>
            <div className="space-y-2">
              <label className={label}>Audio, video, PDF or Word files
                <input type="file" multiple accept={`${acceptedFiles("recording")},${acceptedFiles("reference")}`} className={field}
                  onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
              </label>
              {files.length ? fileList : <p className="flex items-center gap-2 text-xs text-muted"><Upload className="size-4" aria-hidden />You can choose more than one file.</p>}
            </div>
          </> : step === 1 ? <>
            <section className={section}>
              <h3 className="mb-3 text-sm font-semibold text-navy">Assignment and pay</h3>
              <div className={grid}>
            <label className={label}>
              Assign to
              <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className={field}>
                <option value="">Open for eligible experts</option>
                {assignable.map((w) => <option key={w.id} value={w.id}>{w.full_name} · {w.role}</option>)}
              </select>
            </label>
            <label className={label}>
              Due date and time
              <input required type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
            </label>
            <label className={label}>
              Estimated pay
              <input required type="number" min="0" max="9999999999.99" step="0.01" value={pay} onChange={(e) => setPay(e.target.value)} className={field} placeholder="e.g. 45.00" />
            </label>
            <label className={label}>
              Currency
              <input required pattern="[A-Za-z]{3}" minLength={3} maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} className={field} />
            </label>
              </div>
            </section>
        <section className={section}>
          <h3 className="mb-3 text-sm font-semibold text-navy">Transcript format</h3>
          <div className={grid}>
            <label className={label}>
              Transcript format
              <select value={format} onChange={(e) => {
                const value = e.target.value as TranscriptType;
                setFormat(value);
                setProceeding(value === "plain_verbatim" ? "non_court" : proceeding === "non_court" ? "hearing" : proceeding);
                if (value !== "plain_verbatim") setVerbatim("true");
              }} className={field}>
                <option value="texas_ufm">Texas UFM</option>
                <option value="federal">Federal</option>
                <option value="plain_verbatim">Plain verbatim</option>
              </select>
            </label>
            <label className={label}>
              Proceeding
              <select value={proceeding} onChange={(e) => setProceeding(e.target.value)} className={field}>
                {(format === "plain_verbatim" ? ["non_court"] : ["hearing", "trial", "motion", "deposition", "euo", "sworn_statement"])
                  .map((p) => <option key={p} value={p}>{proceedingLabel(p)}</option>)}
              </select>
            </label>
            <label className={label}>
              Case type
              <select value={caseType} onChange={(e) => {
                setCaseType(e.target.value as CaseType); setIdentitiesConfirmed(false);
              }} className={field}>
                {Object.entries(caseTypeLabel).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
          </div>
          {profile && (
            <div className="mt-4 rounded-btn bg-cream p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Format profile</p>
              <p className="mt-1 font-semibold text-navy">{profile.label}</p>
              <p className="mt-1 text-sm text-navy-soft">Verbatim: {profile.verbatim_mode === "clean" ? "Clean" : "True"} · {profile.lines_per_page} lines/page</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
                {profile.guidance.slice(0, 3).map((line) => <li key={line}>{line}</li>)}
              </ul>
            </div>
          )}
          <details className="mt-4 rounded-btn border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold text-navy">Document style and court details</summary>
            <div className={`${grid} mt-4`}>
              <div className="flex flex-wrap gap-4 sm:col-span-2">
                {(["include_index", "include_appearances", "b3_ruled"] as const).map((key) => (
                  <label key={key} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={template[key] ?? key !== "b3_ruled"}
                      onChange={(e) => setTemplate((t) => ({ ...t, [key]: e.target.checked }))} />
                    {{ include_index: "Index", include_appearances: "Appearances", b3_ruled: "B3 ruled box" }[key]}
                  </label>
                ))}
              </div>
              <label className={label}>Font
                <select className={field} value={template.font ?? "courier_new"}
                  onChange={(e) => setTemplate((t) => ({ ...t, font: e.target.value as TemplateOptions["font"] }))}>
                  <option value="courier_new">Courier New</option>
                  {format === "plain_verbatim" && <><option value="times_new_roman">Times New Roman</option><option value="arial">Arial</option></>}
                </select>
              </label>
              <label className={label}>Margins in inches
                <input required className={field} type="number" min=".5" max={format === "plain_verbatim" ? "1.5" : "1.1"} step=".1"
                  value={template.margin_inches ?? .8} onChange={(e) => setTemplate((t) => ({ ...t, margin_inches: Number(e.target.value) }))} />
              </label>
              <label className={label}>Pages per volume (0 keeps one document)
                <input required className={field} type="number" min="0" max="2000" step="1"
                  value={template.volume_pages ?? 0} onChange={(e) => setTemplate((t) => ({ ...t, volume_pages: Math.trunc(Number(e.target.value)) }))} />
              </label>
              {(["caption", "parties", "recording_date", "stipulations"] as const).map((key) => (
                <label key={key} className={label}>
                  {{ caption: "Caption", parties: "Parties", recording_date: "Recording date", stipulations: "Stipulations" }[key]}
                  <input className={field} maxLength={2000} value={template[key] ?? ""}
                    onChange={(e) => setTemplate((t) => ({ ...t, [key]: e.target.value }))} />
                </label>
              ))}
            </div>
          </details>
        </section>

        <section className={section}>
          <h3 className="mb-3 text-sm font-semibold text-navy">Task requirements</h3>
          <div className={grid}>
            <label className={label}>Transcript style
              <select className={field} value={verbatim} onChange={(e) => setVerbatim(e.target.value as typeof verbatim)}>
                <option value="true">True verbatim</option>
                {format === "plain_verbatim" && <option value="clean">Clean verbatim</option>}
              </select>
            </label>
            <label className={label}>Delivery speed
              <select className={field} value={delivery} onChange={(e) => setDelivery(e.target.value as DeliveryTier)}>
                <option value="standard">Standard</option><option value="expedited">Expedited</option>
                <option value="rush">Rush</option><option value="same_day">Same day</option>
              </select>
            </label>
            <label className={label}>Timestamps
              <select className={field} value={timestamps} onChange={(e) => setTimestamps(e.target.value as typeof timestamps)}>
                <option value="off">Not required</option><option value="periodic">Periodic</option>
                <option value="speaker_change">Speaker change</option>
              </select>
            </label>
            {timestamps === "periodic" && <label className={label}>Timestamp interval in seconds
              <input required className={field} type="number" min={1} max={3600} value={interval}
                onChange={(e) => setInterval(Number(e.target.value))} />
            </label>}
            <label className={label}>Certification
              <select className={field} value="no" disabled onChange={() => {}}>
                <option value="no">Not required</option>
              </select>
              <span className="mt-1 block text-xs font-normal text-muted">Certified records are currently unavailable.</span>
            </label>
            {format!=="plain_verbatim"&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={certification} onChange={e=>setCertification(e.target.checked)}/>Certification required</label>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={redacted} onChange={e=>setRedacted(e.target.checked)}/>Redacted copy</label>
            {redacted&&<div className="flex flex-wrap gap-3">{['SSN','DL','PASSPORT','TAXID','FINANCIAL','DOB','ADDRESS','MINOR','OTHER'].map(c=><label key={c} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={categories.includes(c)} onChange={e=>setCategories(e.target.checked?[...categories,c]:categories.filter(x=>x!==c))}/>{c}</label>)}</div>}
            <label className={label}>AI draft
              <select className={field} value={ai ? "yes" : "no"} onChange={(e) => {
                setAi(e.target.value === "yes"); if (e.target.value !== "yes") setExternalAi(false);
              }}>
                <option value="no">Not authorized</option><option value="yes">Authorized by client</option>
              </select>
            </label>
            <label className={label}>External AI
              <select className={field} disabled={!ai} value={externalAi ? "yes" : "no"} onChange={(e) => setExternalAi(e.target.value === "yes")}>
                <option value="no">Self-hosted only</option><option value="yes">Allowed</option>
              </select>
            </label>
            {ai && <label className={label}>Maximum AI runs
              <input required className={field} type="number" min={1} max={50} value={maxAiRuns} onChange={(e) => setMaxAiRuns(Number(e.target.value))} />
            </label>}
          </div>
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
              This matter contains sensitive information
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={protectedCase} disabled={restricted}
                onChange={(e) => { setProtect(e.target.checked); setIdentitiesConfirmed(false); }} />
              Use protected initials for this task
            </label>
            {protectedCase && <div className="space-y-2">
              <label className={label}>Protected identities · Full Name = Initials
                <textarea className={field} rows={3} value={identities}
                  onChange={(e) => { setIdentities(e.target.value); setIdentitiesConfirmed(false); }} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" required checked={identitiesConfirmed} onChange={(e) => setIdentitiesConfirmed(e.target.checked)} />
                I confirm these names and initials, or that none apply
              </label>
            </div>}
            <label className={`${label} sm:max-w-xs`}>Required expert clearance
              <select className={field} value={effectiveClearance} disabled={restricted}
                onChange={(e) => setClearance(e.target.value as ClearanceLevel)}>
                <option value="standard" disabled={sensitive}>Standard</option>
                <option value="confidential">Confidential</option>
                <option value="restricted">Restricted</option>
              </select>
            </label>
          </div>
        </section>

        <section className={section}>
          <h3 className="mb-3 text-sm font-semibold text-navy">Matter glossary</h3>
          <p className="mb-3 text-sm text-muted">Names, places, and exhibits experts see on task details and in the editor.</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_140px_auto] sm:items-end">
            <label className={label}>Term
              <input className={field} maxLength={200} value={term.term} onChange={(e) => setTerm({ ...term, term: e.target.value })} />
            </label>
            <label className={label}>Note or spelling
              <input className={field} maxLength={2000} value={term.expansion} onChange={(e) => setTerm({ ...term, expansion: e.target.value })} />
            </label>
            <label className={label}>Category
              <select className={field} value={term.category} onChange={(e) => setTerm({ ...term, category: e.target.value })}>
                <option value="name">Name</option><option value="place">Place</option>
                <option value="exhibit">Exhibit</option><option value="legal">Legal</option>
              </select>
            </label>
            <Button type="button" variant="secondary" disabled={busy || !term.term.trim()} onClick={addTerm}>Add term</Button>
          </div>
          {glossary.length > 0 && <ul className="mt-4 divide-y divide-line-neutral">
            {glossary.map((g) => <li key={g.term} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div><span className="font-semibold">{g.term}</span> <span className="text-xs text-muted">{g.category}</span>
                {g.expansion && <p className="text-muted">{g.expansion}</p>}</div>
              <button type="button" aria-label={`Delete ${g.term}`} onClick={() => setGlossary((rows) => rows.filter((r) => r.term !== g.term))}
                className="rounded-btn p-2 text-muted hover:bg-cream"><Trash2 className="size-4" /></button>
            </li>)}
          </ul>}
        </section>
          </> : <>
            {fileList}
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {summary.map(([title, value, note]) => <div key={title} className="min-w-0"><dt className="text-xs text-muted">{title}</dt>
                <dd className="break-words">{value}{note && <span className="block text-muted">{note}</span>}</dd></div>)}
            </dl>
          </>}
        </fieldset>
        {progress && <p role="status" className="text-xs text-muted">{progress}</p>}
        <InlineError message={error} />
        {!options && error && <Button type="button" variant="secondary" onClick={() => setLoadAttempt((n) => n + 1)}>Reload clients</Button>}
        <OrderStepsFooter step={step} busy={busy} disabled={!options} submitLabel={busy ? "Creating…" : hasDraft ? "Retry creating task" : "Add task"}
          onBack={() => { setError(null); setStep(step - 1); }}>
          {workerId&&<input aria-label="Assignment reason" placeholder="Assignment reason if workload or skill warnings apply" value={assignmentReason} onChange={e=>setAssignmentReason(e.target.value)} className={field}/>}
          {hasDraft && !busy && <Button type="button" variant="secondary" onClick={() => void discardDraft()}>Discard saved draft</Button>}
        </OrderStepsFooter>
      </form>
    </OrderStepsModal>
  );
}
