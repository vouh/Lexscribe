"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { productionApi, type Intake } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { Button, Card } from "@/components/ui/primitives";

const field = "mt-1 w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy";
export default function NewOrderPage() {
  const router = useRouter();
  const [format, setFormat] = useState("texas_ufm");
  const [caseType, setCaseType] = useState("civil");
  const [timestamp, setTimestamp] = useState("off");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const data = new FormData(e.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const body: Intake = Object.fromEntries(data.entries()) as Intake;
    for (const key of ["filed_public", "redacted_copy_required", "heavy_accents", "nda_required", "confidentiality_accepted", "ai_authorized", "external_ai_authorized"]) body[key] = data.get(key) === "on";
    body.certification_required = false;
    body.audio_seconds = Math.round(Number(text("minutes")) * 60);
    body.file_count = Number(text("file_count"));
    body.speakers = Number(text("speakers"));
    body.timestamp_interval_seconds = Number(text("timestamp_interval_seconds") || 60);
    body.delivery_formats = data.getAll("delivery_formats");
    body.template_options = { caption: text("caption"), parties: text("speaker_names") };
    body.glossary = text("glossary_text").split("\n").filter(Boolean).map(line => {
      const [term, ...note] = line.split("="); return { term: term.trim(), expansion: note.join("=").trim() };
    });
    body.hard_deadline = text("hard_deadline") ? new Date(text("hard_deadline")).toISOString() : null;
    body.proceeding_type = format === "plain_verbatim" ? "non_court" : text("proceeding_type");
    body.verbatim_mode = format === "plain_verbatim" ? text("verbatim_mode") : "true";
    try {
      const order = await productionApi.create(body);
      router.push(`/client/orders/${order.id}`);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const input = (name: string, label: string, required = false, type = "text", defaultValue = "") => (
    <label className="text-sm text-navy" key={name}>{label}<input className={field} name={name} required={required} type={type} defaultValue={defaultValue} /></label>
  );
  return <Card>
    <h1 className="font-display text-2xl text-navy">New order</h1>
    <p className="my-3 text-sm text-muted">Configure your transcript, upload recordings, then accept and pay the quote. Launch delivery is unsigned reference work.</p>
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-3 md:grid-cols-2">
        {input("client_name", "Your name", true)}{input("firm", "Firm")}
        {input("contact_email", "Contact email", true, "email")}{input("billing_contact", "Billing contact", true)}
        {input("matter_name", "Matter name", true)}{input("cause_number", "Cause number")}
        {input("court", "Court")}{input("county", "County")}
        <input name="jurisdiction" value="Texas" readOnly type="hidden" />
        <label className="text-sm text-navy">Service<select name="service" className={field}>
          <option value="transcription">Transcription</option><option value="proofreading">Proofreading · reviewed quote</option>
        </select></label>
        <label className="text-sm text-navy">Format<select name="transcript_type" value={format} onChange={e => setFormat(e.target.value)} className={field}>
          <option value="texas_ufm">Texas UFM</option><option value="federal">Federal</option><option value="plain_verbatim">Plain verbatim</option>
        </select></label>
        <label className="text-sm text-navy">Proceeding<select name="proceeding_type" className={field} key={format}>
          {(format === "plain_verbatim" ? ["non_court"] : ["hearing", "trial", "motion", "deposition", "euo", "sworn_statement"])
            .map(p => <option key={p} value={p}>{p.replaceAll("_", " ")}</option>)}
        </select></label>
        <label className="text-sm text-navy">Verbatim style<select name="verbatim_mode" className={field}>
          <option value="true">True verbatim</option>{format === "plain_verbatim" && <option value="clean">Clean verbatim</option>}
        </select></label>
        <label className="text-sm text-navy">Case type<select name="case_type" value={caseType} onChange={e => setCaseType(e.target.value)} className={field}>
          {["civil", "criminal_appeal", "juvenile", "termination", "non_court"].map(c => <option key={c} value={c}>{c.replaceAll("_", " ")}</option>)}
        </select></label>
        {["juvenile", "termination"].includes(caseType) && <p className="self-center text-sm text-muted">Protected names will use approved initials from the start.</p>}
        {input("redaction_decision_maker", "Attorney / person authorizing redaction", true)}
        {input("standing_protection", "Standing protection instructions")}
        {input("minutes", "Recording length in minutes", true, "number")}
        {input("file_count", "Number of recordings", true, "number", "1")}
        {input("speakers", "Number of speakers", true, "number", "2")}
        <label className="text-sm text-navy">Audio quality<select name="audio_quality" className={field}>
          <option value="good">Good</option><option value="poor">Poor / inconsistent</option>
        </select></label>
        {input("language", "Language", true, "text", "English")}{input("interpreter", "Interpreter")}
        {input("speaker_names", "Known speaker names and roles")}{input("caption", "Preferred caption")}
        <label className="text-sm text-navy">Timestamps<select name="timestamp_mode" value={timestamp} onChange={e => setTimestamp(e.target.value)} className={field}>
          <option value="off">Off</option><option value="periodic">Periodic</option><option value="speaker_change">Speaker change</option>
        </select></label>
        {timestamp === "periodic" && input("timestamp_interval_seconds", "Interval in seconds", true, "number", "60")}
        {input("exhibit_handling", "Exhibit instructions")}{input("multi_volume", "Volume instructions")}
        <label className="text-sm text-navy">Turnaround<select name="delivery_tier" className={field}>
          <option value="standard">Standard · 4–5 business days</option><option value="expedited">Expedited · 2 business days</option>
          <option value="rush">Rush · 24 hours</option><option value="same_day">Same day · up to 8 hours</option>
        </select></label>
        {input("hard_deadline", "Fixed deadline, if required", false, "datetime-local")}
      </div>
      <label className="block text-sm text-navy">Glossary · one term = spelling note per line<textarea name="glossary_text" rows={3} className={field} /></label>
      <label className="block text-sm text-navy">Reference instructions<textarea name="reference_notes" rows={3} className={field} /></label>
      <div className="grid gap-2 text-sm text-navy">
        {[["filed_public", "May be filed or made public"], ["redacted_copy_required", "Also produce a redacted copy"],
          ["heavy_accents", "Heavy accents"], ["nda_required", "NDA required"],
          ["ai_authorized", "Authorize AI assistance"], ["external_ai_authorized", "Authorize approved external AI providers"],
          ["confidentiality_accepted", "I accept the confidentiality and data-handling terms"]].map(([name, label]) =>
          <label key={name} className="flex items-center gap-2"><input type="checkbox" name={name} required={name === "confidentiality_accepted"} defaultChecked={name === "nda_required"} />{label}</label>)}
        <div className="flex gap-4">{["pdf", "docx"].map(f => <label key={f}><input type="checkbox" name="delivery_formats" value={f} defaultChecked /> {f.toUpperCase()}</label>)}</div>
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <Button disabled={busy}>{busy ? "Saving…" : "Create order and upload files"}</Button>
    </form>
  </Card>;
}
