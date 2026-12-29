"use client";

import { useEffect, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { inputClass } from "@/components/ui/data-table";
import { Button } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { formatsApi, type Appearance, type FormatDetails, type FormatField, type FormatPreview, type FormatSettings, type FormatState } from "@/lib/api/formats";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { cn } from "@/lib/utils";

export function TemplateStudio({ orderId, onApplied, onCancel }: { orderId: string; onApplied: () => void; onCancel: () => void }) {
  const { data, error, loading, reload } = useResource(() => formatsApi.state(orderId), [orderId]);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <Studio orderId={orderId} state={data} onApplied={onApplied} onCancel={onCancel} />;
}

/** Pick a template and fill in its facts beside a picture of the real document. */
function Studio({ orderId, state, onApplied, onCancel }: { orderId: string; state: FormatState; onApplied: () => void; onCancel: () => void }) {
  const [tab, setTab] = useState<"template" | "details">("template");
  const [settings, setSettings] = useState<FormatSettings>(state.settings);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const change = (part: Partial<FormatSettings>) => setSettings((now) => ({ ...now, ...part }));
  const template = state.templates.find((t) => t.key === settings.version) ?? state.templates[0];
  const court = template.base !== "B5";
  const groups = [...new Set(state.templates.map((t) => t.group))];
  const ready = settings.interval >= 5 && settings.interval <= 3600;

  async function apply() {
    setBusy(true); setFailure(null);
    try { await formatsApi.apply(orderId, settings); onApplied(); }
    catch (cause) { setFailure(errorMessage(cause)); setBusy(false); }
  }

  return <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm text-navy">
      <div role="group" aria-label="Template editor" className="grid grid-cols-2 rounded-btn border border-line p-0.5">
        {(["template", "details"] as const).map((key) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
          className={cn("rounded-btn py-2 font-semibold", tab === key ? "bg-amber text-on-accent" : "hover:bg-cream")}>{key === "template" ? "Template" : "Details"}</button>)}
      </div>
      {tab === "template" ? <>
        {groups.map((group) => <div key={group}>
          <p className="mb-1 text-xs text-muted">{group}</p>
          <div className="divide-y divide-line-neutral rounded-btn border border-line">
            {state.templates.filter((t) => t.group === group).map((t) => <button key={t.key} type="button" aria-pressed={t.key === settings.version} onClick={() => change({ version: t.key })}
              className={cn("flex w-full items-center gap-3 px-3 py-2 text-left first:rounded-t-btn last:rounded-b-btn", t.key === settings.version ? "bg-amber text-on-accent" : "hover:bg-cream")}>
              <strong className="w-8 shrink-0">{t.key}</strong><span className="flex-1">{t.name}</span>
              {t.key === state.applied ? <span className="text-xs">In use</span> : t.key === state.recommended ? <span className="text-xs">Suggested</span> : null}
              {t.key === settings.version && <Check className="size-4 shrink-0" aria-hidden />}
            </button>)}
          </div>
        </div>)}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">Timestamps<select value={settings.stamps} onChange={(e) => change({ stamps: e.target.value as FormatSettings["stamps"] })} className={inputClass}>
            <option value="off">Off</option><option value="speaker_change">Each speaker change</option><option value="periodic">Every so often</option></select></label>
          {settings.stamps === "periodic" && <label className="block">Every (seconds)<input type="number" min={5} max={3600} value={settings.interval || ""} onChange={(e) => change({ interval: Number(e.target.value) })} className={inputClass} /></label>}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={settings.reference_pages} onChange={(e) => change({ reference_pages: e.target.checked })} />Glossary and sensitive-data index</label>
        {court && <label className="flex items-center gap-2"><input type="checkbox" checked={settings.headings} onChange={(e) => change({ headings: e.target.checked })} />Examination headings</label>}
        {(state.redacted || state.initials) && <p className="text-xs text-muted">{[state.redacted && "A redacted copy is made too.", state.initials && "Protected names show as initials."].filter(Boolean).join(" ")}</p>}
        {state.left_out.length > 0 && <details className="text-xs text-muted"><summary className="cursor-pointer font-semibold text-navy">{state.left_out.length} lines from the uploaded file are left out</summary>
          <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words">{state.left_out.join("\n")}</p></details>}
      </> : <Fields fields={template.fields} details={settings.details} speakers={state.speakers} stipulation={state.stipulation}
        onChange={(details) => change({ details })} />}
      <InlineError message={failure} />
      <div className="sticky bottom-0 -mx-1 flex flex-wrap justify-end gap-2 border-t border-line bg-surface px-1 py-3">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="button" disabled={!ready} onClick={() => void apply()}>{busy ? "Applying…" : `Apply ${settings.version}`}</Button>
      </div>
    </fieldset>
    <div className="min-w-0 lg:sticky lg:top-20 lg:max-h-[76dvh] lg:self-start lg:overflow-y-auto"><Preview orderId={orderId} settings={settings} paused={!ready} onMissing={() => setTab("details")} /></div>
  </div>;
}

function Fields({ fields, details, speakers, stipulation, onChange }: { fields: FormatField[]; details: FormatDetails; speakers: string[]; stipulation: string; onChange: (details: FormatDetails) => void }) {
  const set = (key: string, value: FormatDetails[string]) => onChange({ ...details, [key]: value });
  return <div className="grid gap-3 sm:grid-cols-2">
    {fields.map((field) => {
      const value = details[field.key], text = typeof value === "string" ? value : "";
      if (field.type === "check") return <label key={field.key} className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={value === true} onChange={(e) => set(field.key, e.target.checked)} />{field.label}</label>;
      if (field.type === "appearances") return <Appearances key={field.key} people={Array.isArray(value) ? value : []} onChange={(people) => set(field.key, people)} />;
      if (field.type === "speaker") return <label key={field.key} className="block">{field.label}<select value={text} onChange={(e) => set(field.key, e.target.value)} className={inputClass}><option value="">Not set</option>{speakers.map((name) => <option key={name}>{name}</option>)}</select></label>;
      if (field.type === "certificate") return <label key={field.key} className="block">{field.label}<select value={text || "none"} onChange={(e) => set(field.key, e.target.value)} className={inputClass}><option value="none">None</option><option value="transcriber">Court-approved transcriber</option></select></label>;
      if (field.type === "text") return <div key={field.key} className="sm:col-span-2">
        <label className="block">{field.label}<textarea rows={3} maxLength={4000} value={text} placeholder={field.hint} onChange={(e) => set(field.key, e.target.value)} className={inputClass} /></label>
        {field.key === "stipulations" && !text && <button type="button" className="mt-1 text-xs font-semibold text-violet" onClick={() => set(field.key, stipulation.replace("{witness}", String(details.witness || "the witness")))}>Use standard wording</button>}
      </div>;
      return <label key={field.key} className="block">{field.label}<input type={field.type === "date" ? "date" : "text"} maxLength={300} value={text} placeholder={field.hint} onChange={(e) => set(field.key, e.target.value)} className={inputClass} /></label>;
    })}
  </div>;
}

function Appearances({ people, onChange }: { people: Appearance[]; onChange: (people: Appearance[]) => void }) {
  const change = (at: number, part: Partial<Appearance>) => onChange(people.map((person, i) => (i === at ? { ...person, ...part } : person)));
  return <div role="group" aria-label="Appearances" className="space-y-2 sm:col-span-2">
    <p>Appearances</p>
    {people.map((person, i) => <div key={i} className="grid grid-cols-[1fr_2rem] gap-x-2 rounded-btn border border-line p-2">
      <input aria-label={`Side ${i + 1}`} value={person.side} maxLength={120} placeholder="For the Plaintiff" onChange={(e) => change(i, { side: e.target.value })} className={inputClass} />
      <button type="button" aria-label={`Remove appearance ${i + 1}`} onClick={() => onChange(people.filter((_, n) => n !== i))} className="mt-1.5 inline-flex size-8 items-center justify-center rounded-btn text-muted hover:bg-cream"><X className="size-4" /></button>
      <textarea aria-label={`Name and address ${i + 1}`} rows={3} value={person.text} maxLength={600} placeholder={"Name\nFirm\nCity, State"} onChange={(e) => change(i, { text: e.target.value })} className={`${inputClass} col-span-2`} />
    </div>)}
    {people.length < 16 && <button type="button" onClick={() => onChange([...people, { side: "", text: "" }])} className="inline-flex items-center gap-1 font-semibold text-violet"><Plus className="size-4" aria-hidden />Add person</button>}
  </div>;
}

/** Drawn by the server shortly after each change. The last picture stays until the next one is ready. */
function Preview({ orderId, settings, paused, onMissing }: { orderId: string; settings: FormatSettings; paused: boolean; onMissing: () => void }) {
  const wanted = JSON.stringify(settings);
  const [shown, setShown] = useState<{ key: string; data: FormatPreview } | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  useEffect(() => {
    if (paused) return;
    let stopped = false;
    const timer = setTimeout(() => {
      formatsApi.preview(orderId, JSON.parse(wanted)).then((data) => { if (!stopped) setShown({ key: wanted, data }); },
        (cause) => { if (!stopped) setFailed({ key: wanted, message: errorMessage(cause) }); });
    }, 400);
    return () => { stopped = true; clearTimeout(timer); };
  }, [orderId, wanted, paused]);
  const wrong = failed?.key === wanted ? failed.message : null;
  const waiting = !paused && shown?.key !== wanted && !wrong;
  return <div className="space-y-2">
    {shown && shown.data.missing.length > 0 && <p className="rounded-btn bg-warning-tint px-3 py-2 text-xs text-warning-ink">Blank: {shown.data.missing.join(", ")}. <button type="button" onClick={onMissing} className="font-semibold underline">Fill in</button></p>}
    <div className="relative rounded-btn bg-skeleton p-3" aria-busy={waiting}>
      {wrong && <p role="alert" className="pb-3 text-center text-xs text-error">{wrong}</p>}
      {shown ? <>
        {shown.data.pages.map((page, i) =>
          // eslint-disable-next-line @next/next/no-img-element -- drawn by the server as data, so there is nothing to optimise
          <img key={i} src={page.image} alt={`Page ${page.number} of ${shown.data.total}`} className={cn("mx-auto w-full max-w-2xl shadow-card", i > 0 && "mt-3", waiting && "opacity-60")} />)}
        {shown.data.total > shown.data.pages.length && <p className="pt-3 text-center text-xs text-muted">Showing {shown.data.pages.length} of {shown.data.total} pages</p>}
      </> : !wrong && <div className="mx-auto aspect-[17/22] w-full max-w-2xl animate-pulse bg-surface" />}
    </div>
  </div>;
}
