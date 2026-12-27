"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { productionApi, type Estimate, type Intake } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { money, words } from "@/lib/order-labels";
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

export default function NewOrderPage() {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [format, setFormat] = useState("texas_ufm");
  const [caseType, setCaseType] = useState("civil");
  const [timestamp, setTimestamp] = useState("off");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const plain = format === "plain_verbatim";

  /** Every step stays mounted, so only the visible step's fields are checked before moving on. */
  function stepIsValid() {
    const fields = form.current!.querySelectorAll<HTMLInputElement>(`[data-step="${step}"] :is(input, select, textarea)`);
    for (const field of fields) if (!field.reportValidity()) return false;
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
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step < STEPS.length - 1) return void next();
    if (!stepIsValid()) return;
    setBusy(true); setFailure(null);
    try { router.push(`/client/orders/${(await productionApi.create(readIntake(form.current!))).id}`); }
    catch (err) { setFailure(errorMessage(err)); setBusy(false); }
  }

  const input = (name: string, label: string, props: React.ComponentProps<"input"> = {}) => <Field label={label}><input name={name} className={inputClass} {...props} /></Field>;
  const panel = (index: number, title: string, children: ReactNode) => (
    <section data-step={index} className={step === index ? "space-y-4" : "hidden"} aria-label={title}>
      <h1 className="font-display text-xl font-semibold text-navy">{title}</h1>
      {children}
    </section>
  );

  return (
    <Card className="mx-auto max-w-4xl">
      <ol className="mb-6 grid grid-cols-5 gap-2" aria-label="Order steps">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} className={cn("border-t-4 pt-2 text-xs sm:text-sm", i < step ? "border-success text-navy" : i === step ? "border-amber font-semibold text-navy" : "border-line text-muted")}>{name}</li>
        ))}
      </ol>
      <form ref={form} onSubmit={submit} noValidate className="space-y-6">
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
          <Field label="Service"><select name="service" className={inputClass}><option value="transcription">Transcription</option><option value="proofreading">Proofreading (we review and quote)</option></select></Field>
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
          {input("minutes", "Total length in minutes", { required: true, type: "number", min: "0.1", max: "60000", step: "any" })}
          {input("file_count", "Number of recordings", { required: true, type: "number", min: 1, max: 100, defaultValue: 1 })}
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
          <p className="text-sm text-muted">You upload your files on the next page. Nothing is charged until you accept the quote. We deliver unsigned reference transcripts.</p>
          <div className="space-y-2">
            <Check name="nda_required" label="Require a confidentiality agreement for everyone on this order" defaultChecked />
            <Check name="confidentiality_accepted" required label="I accept the confidentiality and data-handling terms" />
          </div>
        </>)}

        <InlineError message={failure} />
        <div className="flex justify-between border-t border-line-neutral pt-5">
          <Button type="button" variant="secondary" disabled={step === 0 || busy} onClick={() => { setFailure(null); setStep(step - 1); }}>Back</Button>
          <Button disabled={busy}>{step < STEPS.length - 1 ? "Continue" : busy ? "Placing order…" : "Place order"}</Button>
        </div>
      </form>
    </Card>
  );
}
