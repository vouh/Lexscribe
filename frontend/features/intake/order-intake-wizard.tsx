"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, FileAudio2, FileText, LockKeyhole, Plus, ShieldCheck, Trash2, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";
import { acceptQuote, ApiError, requestQuoteEstimate, type QuoteEstimateResponse } from "@/lib/api/client";
import { useRouter } from "next/navigation";

type IntakeData = {
  contactName: string;
  firm: string;
  email: string;
  billingEmail: string;
  matterName: string;
  causeNumber: string;
  court: string;
  county: string;
  transcriptType: string;
  certified: string;
  verbatim: string;
  proceeding: string;
  caseType: string;
  willBeFiled: string;
  redaction: string;
  redactionDecision: string;
  audioMinutes: string;
  speakerCount: string;
  audioQuality: string;
  accents: string;
  language: string;
  turnaround: string;
  deadline: string;
  deliveryFormat: string;
  timestamping: boolean;
  aiConsent: "" | "authorized" | "declined";
  nda: boolean;
  notes: string;
};

const initialData: IntakeData = {
  contactName: "", firm: "", email: "", billingEmail: "", matterName: "", causeNumber: "", court: "", county: "",
  transcriptType: "", certified: "", verbatim: "true", proceeding: "", caseType: "", willBeFiled: "", redaction: "",
  redactionDecision: "", audioMinutes: "", speakerCount: "", audioQuality: "", accents: "no", language: "English",
  turnaround: "", deadline: "", deliveryFormat: "docx_pdf", timestamping: false, aiConsent: "", nda: false, notes: "",
};

const steps = ["Matter", "Transcript", "Recording", "Delivery", "Review"];
const inputClass = "mt-1.5 h-11 w-full rounded-btn border border-line bg-white px-3.5 text-sm text-navy outline-none transition focus:border-violet focus:ring-2 focus:ring-violet/20";
const labelClass = "block text-sm font-semibold text-navy-soft";

export function OrderIntakeWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [data, setData] = useState<IntakeData>(initialData);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [quote, setQuote] = useState<QuoteEstimateResponse | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [acceptBusy, setAcceptBusy] = useState(false);

  const juvenile = data.caseType === "juvenile" || data.caseType === "parental_termination";
  const update = <K extends keyof IntakeData,>(key: K, value: IntakeData[K]) => setData((current) => ({ ...current, [key]: value }));
  const fileSummary = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);

  function validateCurrentStep() {
    if (step === 0 && (!data.contactName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()) || !data.matterName.trim() || !data.caseType)) return "Enter a name, valid contact email, matter reference, and case type to continue.";
    if (step === 1 && (!data.transcriptType || !data.certified || !data.proceeding.trim() || (!juvenile && !data.willBeFiled) || (data.redaction === "redacted_copy" && !data.redactionDecision))) return "Complete the required transcript, filing, and redaction decision fields to continue.";
    if (step === 2 && (!Number.isFinite(Number(data.audioMinutes)) || Number(data.audioMinutes) <= 0 || !Number.isInteger(Number(data.speakerCount)) || Number(data.speakerCount) <= 0 || !data.audioQuality || files.length === 0)) return "Enter a positive audio length, whole-number speaker count, audio quality, and select at least one recording file to continue.";
    if (step === 3 && (!data.turnaround || !data.deliveryFormat)) return "Choose a turnaround and delivery format to continue.";
    return "";
  }

  function next() {
    const issue = validateCurrentStep();
    if (issue) { setError(issue); return; }
    setError("");
    setStep((current) => Math.min(current + 1, steps.length - 1));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data.aiConsent) {
      setError("Choose whether AI-assisted drafting is authorized for this order.");
      return;
    }
    setError("");
    setQuoteBusy(true);
    setQuote(null);
    try {
      const result = await requestQuoteEstimate({
        audio_minutes: Number(data.audioMinutes),
        speaker_count: Number(data.speakerCount),
        audio_quality: data.audioQuality as "good" | "mixed" | "poor",
        heavy_accents: data.accents === "yes",
        transcript_type: data.transcriptType as "texas_ufm" | "federal" | "plain_verbatim",
        verbatim_style: data.verbatim as "true" | "clean",
        timestamping: data.timestamping,
        turnaround: data.turnaround as "standard" | "expedited" | "rush" | "same_day",
      });
      setQuote(result);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        setError("The quote service is not available yet. Your intake remains here; please try again after the client quote endpoint is deployed.");
      } else if (cause instanceof ApiError && cause.status === 401) {
        setError("Please sign in to request a quote. Client sign-in is not connected yet.");
      } else {
        setError("We could not reach the quote service. Your intake is still on this page. Check the connection and try again.");
      }
    } finally {
      setQuoteBusy(false);
    }
  }

  async function acceptCurrentQuote() {
    if (!quote) return;
    setError("");
    setAcceptBusy(true);
    try {
      const result = await acceptQuote(quote.quote_id);
      if (result.payment_url) {
        const destination = new URL(result.payment_url, window.location.origin);
        if (destination.protocol !== "https:" && destination.origin !== window.location.origin) throw new Error("The checkout link is not secure.");
        window.location.assign(destination.href);
      } else router.push(`/client/orders/${encodeURIComponent(result.order_id)}`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) setError("Quote acceptance is not available yet. No order or payment was created.");
      else if (cause instanceof ApiError && cause.status === 401) setError("Please sign in before accepting a quote. Client sign-in is not connected yet.");
      else setError("We could not accept this quote. Its price and expiry will be checked by the service when connected.");
    } finally {
      setAcceptBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[900px]">
      <div className="mb-5 flex items-center gap-2 text-xs font-semibold text-muted"><LockKeyhole className="size-4 text-teal" /> Your details remain in this page until you request a quote. Recording contents are not sent with the quote request.</div>
      <div className="mb-5 flex items-center justify-between text-sm"><span className="font-bold text-navy">Step {step + 1} of {steps.length}: {steps[step]}</span><span className="text-muted">About 4 minutes</span></div>
      <div className="mb-6 flex gap-1.5" aria-label={`Step ${step + 1} of ${steps.length}`}>
        {steps.map((name, index) => <div key={name} className={cn("h-1.5 flex-1 rounded-full", index <= step ? "bg-violet" : "bg-line")} />)}
      </div>

      <form onSubmit={submit} className="rounded-card border border-line bg-white p-5 shadow-card sm:p-8">
        {step === 0 && <StepSection title="Who and what is this matter?" description="We’ll use these details to prepare the order record and communicate with your team.">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Your name" required><input className={inputClass} autoComplete="name" value={data.contactName} onChange={(e) => update("contactName", e.target.value)} /></Field>
            <Field label="Firm or organization"><input className={inputClass} autoComplete="organization" value={data.firm} onChange={(e) => update("firm", e.target.value)} /></Field>
            <Field label="Contact email" required><input type="email" className={inputClass} autoComplete="email" value={data.email} onChange={(e) => update("email", e.target.value)} /></Field>
            <Field label="Billing email"><input type="email" className={inputClass} value={data.billingEmail} onChange={(e) => update("billingEmail", e.target.value)} /></Field>
            <Field label={juvenile ? "Matter reference (use initials or alias)" : "Matter or case name"} required><input className={inputClass} value={data.matterName} onChange={(e) => update("matterName", e.target.value)} /><span className="mt-1 block text-xs font-normal leading-5 text-muted">{juvenile ? "Do not enter a minor’s full name. Use initials or an alias from the first keystroke." : "Use a reference that helps you identify this matter."}</span></Field>
            <Field label="Case type" required><select className={inputClass} value={data.caseType} onChange={(e) => update("caseType", e.target.value)}><option value="">Select case type</option><option value="civil">Civil</option><option value="criminal">Criminal appeal</option><option value="juvenile">Juvenile</option><option value="parental_termination">Parental-rights termination</option><option value="non_court">Non-court proceeding</option></select></Field>
            <Field label="Cause number"><input className={inputClass} value={data.causeNumber} onChange={(e) => update("causeNumber", e.target.value)} /></Field>
            <Field label="Court and county"><div className="grid grid-cols-2 gap-2"><input aria-label="Court" placeholder="Court" className={inputClass} value={data.court} onChange={(e) => update("court", e.target.value)} /><input aria-label="County" placeholder="County" className={inputClass} value={data.county} onChange={(e) => update("county", e.target.value)} /></div></Field>
          </div>
        </StepSection>}

        {step === 1 && <StepSection title="Configure the transcript" description="Your selections determine the format, certification needs, and applicable workflow.">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Transcript type" required><select className={inputClass} value={data.transcriptType} onChange={(e) => update("transcriptType", e.target.value)}><option value="">Choose a format</option><option value="texas_ufm">Texas UFM</option><option value="federal">Federal</option><option value="plain_verbatim">Plain Verbatim</option></select></Field>
            <Field label="Certification" required><select className={inputClass} value={data.certified} onChange={(e) => update("certified", e.target.value)}><option value="">Choose certification</option><option value="certified">Certified</option><option value="uncertified">Uncertified</option></select></Field>
            <Field label="Verbatim style"><select className={inputClass} value={data.verbatim} onChange={(e) => update("verbatim", e.target.value)}><option value="true">True verbatim</option><option value="clean">Clean verbatim</option></select></Field>
            <Field label="Proceeding type" required><input className={inputClass} placeholder="e.g. deposition, hearing" value={data.proceeding} onChange={(e) => update("proceeding", e.target.value)} /></Field>
            {!juvenile && <Field label="Will the transcript be filed or made public?" required><select className={inputClass} value={data.willBeFiled} onChange={(e) => update("willBeFiled", e.target.value)}><option value="">Choose one</option><option value="yes">Yes</option><option value="no">No</option></select></Field>}
            <Field label="Sensitive-data handling"><select className={inputClass} value={data.redaction} onChange={(e) => update("redaction", e.target.value)}><option value="">Choose an option</option><option value="redacted_copy">Redacted filing copy requested</option><option value="tag_index">Tag and index only</option><option value="unsure">I need guidance</option></select></Field>
            {data.redaction === "redacted_copy" && <Field label="Who will make the final redaction decision?"><select className={inputClass} value={data.redactionDecision} onChange={(e) => update("redactionDecision", e.target.value)}><option value="">Choose one</option><option value="client">Client / filing party</option><option value="other">Other authorized person</option></select></Field>}
          </div>
          {juvenile && <div className="mt-5 flex gap-3 rounded-xl border border-warning/30 bg-warning-tint p-4 text-sm leading-6 text-navy-soft"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-warning-ink" /><p><strong className="text-navy">Juvenile privacy workflow:</strong> use initials or an alias from the first keystroke. Do not include the minor’s full name in the matter reference or notes.</p></div>}
        </StepSection>}

        {step === 2 && <StepSection title="Tell us about the recording" description="Share the recording details. File transfer will use the secure upload service when the backend integration is available.">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Total audio length (minutes)" required><input type="number" min="1" className={inputClass} value={data.audioMinutes} onChange={(e) => update("audioMinutes", e.target.value)} /></Field>
            <Field label="Number of speakers" required><input type="number" min="1" className={inputClass} value={data.speakerCount} onChange={(e) => update("speakerCount", e.target.value)} /></Field>
            <Field label="Audio quality" required><select className={inputClass} value={data.audioQuality} onChange={(e) => update("audioQuality", e.target.value)}><option value="">Choose quality</option><option value="good">Clear / consistent</option><option value="mixed">Mixed or inconsistent</option><option value="poor">Poor</option></select></Field>
            <Field label="Heavy accents or non-native speakers"><select className={inputClass} value={data.accents} onChange={(e) => update("accents", e.target.value)}><option value="no">No / not known</option><option value="yes">Yes</option></select></Field>
            <Field label="Language or interpreter needs"><input className={inputClass} value={data.language} onChange={(e) => update("language", e.target.value)} /></Field>
            <Field label="Known speakers, names, or roles"><input className={inputClass} placeholder="Optional" value={data.notes} onChange={(e) => update("notes", e.target.value)} /></Field>
          </div>
          <div className="mt-6 rounded-xl border border-dashed border-line bg-bg/60 p-5 sm:p-6">
            <div className="flex items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-cream text-navy"><UploadCloud className="size-5" /></span><div className="min-w-0 flex-1"><h3 className="font-bold text-navy">Recording files</h3><p className="mt-1 text-sm leading-6 text-muted">Select audio or video files to include with your intake. Files remain in this browser session; this demo does not upload them.</p><label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-btn border border-line bg-white px-4 py-2.5 text-sm font-bold text-navy hover:bg-cream"><Plus className="size-4" /> Choose files<input className="sr-only" type="file" multiple accept="audio/*,video/*" onChange={(e) => setFiles((current) => [...current, ...Array.from(e.target.files ?? [])])} /></label></div></div>
            {files.length > 0 && <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-white">{files.map((file, index) => <li key={`${file.name}-${index}`} className="flex items-center gap-3 px-3 py-2.5 text-sm"><FileAudio2 className="size-4 shrink-0 text-violet" /><span className="min-w-0 flex-1 truncate text-navy">{file.name}</span><span className="shrink-0 text-xs text-muted">{formatBytes(file.size)}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} className="rounded p-1 text-muted hover:bg-error-tint hover:text-error"><Trash2 className="size-4" /></button></li>)}</ul>}
            {files.length > 0 && <p className="mt-2 text-xs text-muted">{files.length} file{files.length === 1 ? "" : "s"} selected · {formatBytes(fileSummary)} total</p>}
          </div>
        </StepSection>}

        {step === 3 && <StepSection title="Set delivery preferences" description="Tell us your target turnaround and how you’d like the finished package delivered.">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Turnaround" required><select className={inputClass} value={data.turnaround} onChange={(e) => update("turnaround", e.target.value)}><option value="">Choose turnaround</option><option value="standard">Standard · 4–5 business days</option><option value="expedited">Expedited · 2 business days</option><option value="rush">Rush · 24 hours</option><option value="same_day">Same-day · within 8 hours</option></select></Field>
            <Field label="Hard deadline"><input type="datetime-local" className={inputClass} value={data.deadline} onChange={(e) => update("deadline", e.target.value)} /></Field>
            <Field label="Delivery format" required><select className={inputClass} value={data.deliveryFormat} onChange={(e) => update("deliveryFormat", e.target.value)}><option value="">Choose format</option><option value="docx_pdf">DOCX and PDF</option><option value="docx">DOCX</option><option value="pdf">PDF</option></select></Field>
            <Field label="Reference materials"><div className="flex min-h-11 items-center rounded-btn border border-line bg-[#fbfaf8] px-3.5 text-sm text-muted"><FileText className="mr-2 size-4" /> Glossaries and exhibits can be shared after order setup.</div></Field>
          </div>
          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4"><input type="checkbox" checked={data.timestamping} onChange={(e) => update("timestamping", e.target.checked)} className="mt-1 size-4 accent-violet" /><span><span className="block text-sm font-bold text-navy">Include timestamps</span><span className="mt-1 block text-sm leading-6 text-muted">Request timestamp markers in the transcript.</span></span></label>
          <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4"><input type="checkbox" checked={data.nda} onChange={(e) => update("nda", e.target.checked)} className="mt-1 size-4 accent-violet" /><span><span className="block text-sm font-bold text-navy">I need an NDA</span><span className="mt-1 block text-sm leading-6 text-muted">Let the team know that an NDA is required for this matter.</span></span></label>
        </StepSection>}

        {step === 4 && <StepSection title={quote ? "Your quote" : "Review your intake"} description={quote ? "Review the quote returned by the pricing service. The price shown is the backend’s authoritative estimate." : "Check your selections before requesting an authoritative quote."}>
          {quote ? <QuoteReview quote={quote} /> : <>
          <div className="grid gap-4 sm:grid-cols-2">{[
            ["Contact", `${data.contactName} · ${data.email}`], ["Matter", `${data.matterName}${data.causeNumber ? ` · ${data.causeNumber}` : ""}`],
            ["Case type", labelCase(data.caseType)], ["Transcript", `${labelTranscript(data.transcriptType)} · ${data.certified}`],
            ["Recording", `${data.audioMinutes} minutes · ${data.speakerCount} speakers · ${data.audioQuality} quality`], ["Turnaround", labelTurnaround(data.turnaround)],
            ["Delivery", `${labelDelivery(data.deliveryFormat)}${data.timestamping ? " · timestamps" : ""}`], ["Files", `${files.length} selected · ${formatBytes(fileSummary)} total`],
            ["AI preference", data.aiConsent === "authorized" ? "AI-assisted drafting authorized" : data.aiConsent === "declined" ? "Manual transcription requested" : "Not selected"],
          ].map(([label, value]) => <div key={label} className="rounded-xl bg-bg p-4"><p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p><p className="mt-1.5 text-sm font-semibold text-navy">{value || "Not provided"}</p></div>)}</div>
          <div className="mt-5 rounded-xl border border-info/20 bg-info-tint/60 p-4 text-sm leading-6 text-navy-soft"><strong className="text-navy">Quote and payment:</strong> the pricing service calculates the estimate. This request sends pricing factors only; contact details and recording files are not included.</div>
          <fieldset className="mt-5 rounded-xl border border-line p-4"><legend className="px-1 text-sm font-bold text-navy">AI-assisted drafting preference <span className="text-error">*</span></legend><p className="mb-3 text-sm leading-6 text-muted">Your choice applies to this order. If you decline, the planned workflow routes the work for manual transcription.</p><div className="grid gap-3 sm:grid-cols-2"><label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3", data.aiConsent === "authorized" ? "border-violet bg-info-tint/50" : "border-line")}><input type="radio" name="ai-consent" value="authorized" checked={data.aiConsent === "authorized"} onChange={() => update("aiConsent", "authorized")} className="mt-1 size-4 accent-violet" /><span><span className="block text-sm font-bold text-navy">Authorize AI-assisted draft</span><span className="mt-1 block text-xs leading-5 text-muted">A human still verifies every line.</span></span></label><label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3", data.aiConsent === "declined" ? "border-violet bg-info-tint/50" : "border-line")}><input type="radio" name="ai-consent" value="declined" checked={data.aiConsent === "declined"} onChange={() => update("aiConsent", "declined")} className="mt-1 size-4 accent-violet" /><span><span className="block text-sm font-bold text-navy">Do not use AI drafting</span><span className="mt-1 block text-xs leading-5 text-muted">Request manual transcription for this order.</span></span></label></div><p className="mt-3 text-xs leading-5 text-muted">External AI providers require explicit authorization and provider review. This demo records the preference only; it does not send it to a server.</p></fieldset>
          </>}
        </StepSection>}

        {error && <p role="alert" className="mt-6 rounded-lg bg-error-tint px-4 py-3 text-sm font-semibold text-error">{error}</p>}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <button type="button" onClick={() => { setError(""); setStep((current) => Math.max(0, current - 1)); }} disabled={step === 0} className="inline-flex items-center gap-2 rounded-btn px-4 py-2.5 text-sm font-bold text-navy disabled:cursor-not-allowed disabled:opacity-40"><ArrowLeft className="size-4" /> Back</button>
          {step < steps.length - 1 ? <button type="button" onClick={next} className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy hover:bg-amber-hover">Continue <ArrowRight className="size-4" /></button> : quote ? <div className="flex flex-wrap gap-3"><button type="button" onClick={() => { setQuote(null); setError(""); }} className="inline-flex items-center gap-2 rounded-btn border border-line px-5 py-3 text-sm font-bold text-navy hover:bg-cream">Edit intake</button><button type="button" onClick={acceptCurrentQuote} disabled={acceptBusy} className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy hover:bg-amber-hover disabled:cursor-wait disabled:opacity-60">{acceptBusy ? "Creating order…" : <>Accept quote <ArrowRight className="size-4" /></>}</button></div> : <button type="submit" disabled={quoteBusy} className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy hover:bg-amber-hover disabled:cursor-wait disabled:opacity-60">{quoteBusy ? "Requesting quote…" : <><Check className="size-4" /> Request quote</>}</button>}
        </div>
      </form>
      <p className="mt-4 text-center text-xs leading-5 text-muted">Do not include highly sensitive personal information in notes or filenames until secure upload is connected.</p>
    </div>
  );
}

function StepSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <section><h2 className="font-display text-2xl font-bold text-navy sm:text-[28px]">{title}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{description}</p><div className="mt-7">{children}</div></section>;
}

function QuoteReview({ quote }: { quote: QuoteEstimateResponse }) {
  const amount = formatQuoteAmount(quote.total_amount_minor, quote.currency);
  const expires = new Date(quote.expires_at);
  return <div className="rounded-xl border border-line bg-white p-5 sm:p-7">
    <p className="eyebrow">Estimated service price</p>
    <p className="mt-2 font-display text-4xl font-bold tabular-nums text-navy">{amount}</p>
    <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
      <div><p className="text-xs font-bold uppercase tracking-wide text-muted">Estimated delivery</p><p className="mt-1 text-sm font-semibold text-navy">{quote.delivery_estimate}</p></div>
      <div><p className="text-xs font-bold uppercase tracking-wide text-muted">Quote valid until</p><p className="mt-1 text-sm font-semibold text-navy">{Number.isNaN(expires.getTime()) ? quote.expires_at : expires.toLocaleString()}</p></div>
    </div>
    <p className="mt-5 rounded-lg bg-bg p-3 text-xs leading-5 text-muted">This quote is an estimate from the pricing service. The backend controls the price, expiry, and final order total. Internal costs and payroll are not displayed.</p>
    <p className="mt-3 text-xs text-muted">Quote reference: <span className="font-mono text-navy-soft">{quote.quote_id}</span></p>
  </div>;
}

function formatQuoteAmount(amountMinor: number, currency: string) {
  try {
    if (!Number.isFinite(amountMinor) || !/^[A-Z]{3}$/.test(currency)) throw new Error("Invalid quote amount");
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amountMinor / 100);
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <label className={labelClass}>{label}{required && <span className="ml-1 text-error" aria-label="required">*</span>}{children}</label>;
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function labelCase(value: string) { return ({ civil: "Civil", criminal: "Criminal appeal", juvenile: "Juvenile", parental_termination: "Parental-rights termination", non_court: "Non-court proceeding" } as Record<string, string>)[value] ?? value; }
function labelTranscript(value: string) { return ({ texas_ufm: "Texas UFM", federal: "Federal", plain_verbatim: "Plain Verbatim" } as Record<string, string>)[value] ?? value; }
function labelTurnaround(value: string) { return ({ standard: "Standard", expedited: "Expedited", rush: "Rush", same_day: "Same-day" } as Record<string, string>)[value] ?? value; }
function labelDelivery(value: string) { return ({ docx_pdf: "DOCX + PDF", docx: "DOCX", pdf: "PDF" } as Record<string, string>)[value] ?? value; }
