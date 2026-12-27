"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { ASSESSMENT_TYPES, ASSESSMENT_KINDS, adminApi, type QuestionDetails, type AssessmentQuestion, type AssessmentSet } from "@/lib/api/admin";
import { AssessmentAudioInput } from "@/components/admin/assessment-audio-input";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";

type Draft = { key: string; id: string | null; prompt: string; options: string[]; correct: number; marks: string; details: QuestionDetails };
const LETTERS = "ABCDEF";
const iconButton = "grid size-9 place-items-center rounded-btn border border-line text-muted hover:bg-cream hover:text-navy disabled:opacity-40";

let made = 0;
const detailDefaults = (): QuestionDetails => ({ reference_answer: "", audio_id: null, task_mode: "transcribe", transcript_type: "texas_ufm", starter_text: "" });
const blank = (): Draft => ({ key: `new-${++made}`, id: null, prompt: "", options: ["", ""], correct: 0, marks: "", details: detailDefaults() });
const toDraft = (q: AssessmentQuestion): Draft => ({
  key: q.id, id: q.id, prompt: q.prompt, options: q.options.map((o) => o.label),
  correct: Math.max(0, q.options.findIndex((o) => o.key === q.correct_option_key)), marks: String(q.marks), details: { ...detailDefaults(), ...q.details },
});

/** 100 marks shared so the total is exact, e.g. 33.34 + 33.33 + 33.33. */
function shareMarks(count: number): string[] {
  const each = Math.floor(10000 / count);
  return Array.from({ length: count }, (_, i) => String((each + (i < 10000 - each * count ? 1 : 0)) / 100));
}

export default function AssessmentBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, loading, reload } = useResource(async () => {
    const [sets, questions] = await Promise.all([adminApi.assessments(), adminApi.questions(id)]);
    const set = sets.find((s) => s.id === id);
    if (!set) throw new Error("This assessment no longer exists.");
    return { set, questions };
  }, [id]);
  if (error) return <ErrorCard error={error} onRetry={reload} />;
  if (!data || loading) return <LoadingCard rows={6} />;
  return <Builder set={data.set} questions={data.questions} onReload={reload} />;
}

function Builder({ set, questions, onReload }: { set: AssessmentSet; questions: AssessmentQuestion[]; onReload: () => void }) {
  const [form, setForm] = useState(set);
  const [drafts, setDrafts] = useState<Draft[]>(() => questions.map(toDraft));
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const audioBusy = Object.values(uploading).some(Boolean);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const confirm = useConfirm();
  const router = useRouter();
  const live = set.is_active;
  const isMcq = form.assessment_type === "mcq";
  const isAudio = form.assessment_type === "audio";
  const cents = drafts.reduce((sum, d) => sum + Math.round((Number(d.marks) || 0) * 100), 0);
  const total = cents / 100;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const edit = (patch: Partial<AssessmentSet>) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };
  const change = (update: (all: Draft[]) => Draft[]) => { setDrafts(update); setDirty(true); };
  const editQuestion = (key: string, patch: Partial<Draft>) => change((all) => all.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const move = (index: number, by: number) => change((all) => { const next = [...all]; [next[index], next[index + by]] = [next[index + by], next[index]]; return next; });
  const removeOption = (d: Draft, index: number) => editQuestion(d.key, {
    options: d.options.filter((_, i) => i !== index),
    correct: d.correct === index ? 0 : d.correct > index ? d.correct - 1 : d.correct,
  });

  function problem(): string | null {
    if (!form.title.trim()) return "Give the assessment a title.";
    if (!(form.passing_score_pct >= 1 && form.passing_score_pct <= 100)) return "The pass mark must be between 1 and 100.";
    if (form.is_timed && !((form.time_limit_minutes ?? 0) >= 1)) return "Enter the time limit in minutes.";
    if (form.allow_retakes && !(form.max_attempts >= 2)) return "Allow at least 2 attempts, or turn retakes off.";
    for (const [i, d] of drafts.entries()) {
      if (!d.prompt.trim()) return `Question ${i + 1} has no text.`;
      if (isMcq && d.options.some((o) => !o.trim())) return `Question ${i + 1} has an empty answer. Fill it in or remove it.`;
      if (isAudio && !d.details.audio_id) return `Upload and check audio for task ${i + 1}.`;
      if (isAudio && d.details.task_mode === "proofread" && !d.details.starter_text.trim()) return `Provide the transcript to proofread for task ${i + 1}.`;
      if (!(Number(d.marks) > 0)) return `Give question ${i + 1} some marks.`;
    }
    return null;
  }

  async function save(activate: boolean) {
    if (audioBusy) { setFailure("Wait for the recording upload and security check to finish."); return; }
    const wrong = problem() ?? (activate && total !== 100 ? `Marks must add up to 100 to activate. They add up to ${total}.` : null);
    if (wrong) { setFailure(wrong); return; }
    setBusy(true); setFailure(null);
    try {
      await adminApi.saveAssessment(set.id, {
        ...form, title: form.title.trim(), is_active: activate, max_attempts: form.allow_retakes ? form.max_attempts : 1,
        questions: drafts.map((d) => ({
          id: d.id, prompt: d.prompt.trim(), marks: d.marks, correct_option_key: isMcq ? LETTERS[d.correct] : "", details: d.details,
          options: isMcq ? d.options.map((label, i) => ({ key: LETTERS[i], label: label.trim() })) : [],
        })),
      });
      setDirty(false);
      onReload();
    } catch (e) { setFailure(errorMessage(e)); setBusy(false); }
  }
  async function leave() {
    if (await confirm({ title: "Leave without saving?", message: "Your changes to this assessment will be lost.", confirmLabel: "Leave", cancelLabel: "Stay", tone: "danger" })) router.push("/admin/assessments");
  }
  async function deactivate() {
    setBusy(true); setFailure(null);
    try { await adminApi.updateAssessment(set.id, { ...set, is_active: false }); onReload(); }
    catch (e) { setFailure(errorMessage(e)); setBusy(false); }
  }

  return (
    <div className="space-y-5 pb-24 text-sm text-navy">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/assessments" onClick={(e) => { if (dirty) { e.preventDefault(); void leave(); } }}
          className="inline-flex items-center gap-2 font-semibold text-violet hover:underline"><ArrowLeft className="size-4" aria-hidden />Back to assessments</Link>
        <Badge tone={live ? "success" : "neutral"}>{live ? "Active" : "Draft"}</Badge>
        {set.is_compulsory && <Badge tone="warning">Compulsory</Badge>}
      </div>
      {live && <p className="rounded-btn border border-amber bg-cream px-4 py-3">Workers can take this now. Deactivate it to make changes.</p>}

      <fieldset disabled={live || busy || audioBusy} className="space-y-5">
        <Card>
          <CardTitle>{ASSESSMENT_KINDS[form.assessment_type]}</CardTitle>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="md:col-span-2">Title<input value={form.title} maxLength={255} onChange={(e) => edit({ title: e.target.value })} className={inputClass} /></label>
            <label>Purpose<select value={form.category} className={inputClass}
              onChange={(e) => edit({ category: e.target.value, ...(e.target.value === "preshift" ? { is_timed: true, time_limit_minutes: 15 } : {}) })}>
              {Object.entries(ASSESSMENT_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label>Pass mark (%)<input type="number" min={1} max={100} value={form.passing_score_pct} onChange={(e) => edit({ passing_score_pct: Number(e.target.value) })} className={inputClass} /></label>
            <label className="md:col-span-2 xl:col-span-4">Instructions for workers<textarea rows={2} value={form.instructions} onChange={(e) => edit({ instructions: e.target.value })} className={inputClass} /></label>
            <label className="flex items-start gap-2 md:col-span-2 xl:col-span-4"><input type="checkbox" className="mt-1" checked={form.is_compulsory} onChange={(e) => edit({ is_compulsory: e.target.checked })} />Compulsory: workers must pass it before they can work</label>
            <div>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_timed} disabled={form.category === "preshift"} onChange={(e) => edit({ is_timed: e.target.checked, time_limit_minutes: e.target.checked ? form.time_limit_minutes ?? 15 : null })} />Time limit</label>
              {form.category === "preshift" ? <p className="mt-2 text-muted">Pre-shift is always 15 minutes.</p>
                : form.is_timed && <label className="mt-2 block">Minutes<input type="number" min={1} max={600} value={form.time_limit_minutes ?? ""} onChange={(e) => edit({ time_limit_minutes: Number(e.target.value) || null })} className={inputClass} /></label>}
            </div>
            <div>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.allow_retakes} onChange={(e) => edit({ allow_retakes: e.target.checked, max_attempts: e.target.checked ? Math.max(2, form.max_attempts) : 1 })} />Allow retakes</label>
              {form.allow_retakes && <label className="mt-2 block">Attempts in total<input type="number" min={2} max={100} value={form.max_attempts} onChange={(e) => edit({ max_attempts: Number(e.target.value) })} className={inputClass} /></label>}
            </div>
          </div>
        </Card>

        {drafts.map((d, index) => (
          <Card key={d.key} aria-label={`Question ${index + 1}`}>
            <div className="mb-3 flex items-center gap-2">
              <h2 className="mr-auto font-display text-base font-semibold">Question {index + 1}</h2>
              <button type="button" className={iconButton} disabled={index === 0} aria-label={`Move question ${index + 1} up`} onClick={() => move(index, -1)}><ArrowUp className="size-4" aria-hidden /></button>
              <button type="button" className={iconButton} disabled={index === drafts.length - 1} aria-label={`Move question ${index + 1} down`} onClick={() => move(index, 1)}><ArrowDown className="size-4" aria-hidden /></button>
              <button type="button" className={iconButton} aria-label={`Delete question ${index + 1}`} onClick={() => change((all) => all.filter((x) => x.key !== d.key))}><Trash2 className="size-4" aria-hidden /></button>
            </div>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem]">
              <label>Question<textarea rows={2} maxLength={2000} value={d.prompt} onChange={(e) => editQuestion(d.key, { prompt: e.target.value })} className={inputClass} /></label>
              <label>Marks<input type="number" min={0.01} max={100} step="any" value={d.marks} onChange={(e) => editQuestion(d.key, { marks: e.target.value })} className={inputClass} /></label>
            </div>
            {isAudio && <div className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Task<select value={d.details.task_mode} onChange={(e) => editQuestion(d.key, { details: { ...d.details, task_mode: e.target.value as "transcribe" | "proofread" } })} className={inputClass}><option value="transcribe">Transcribe the recording</option><option value="proofread">Proofread a transcript</option></select></label>
                <label>Required format<select value={d.details.transcript_type} onChange={(e) => editQuestion(d.key, { details: { ...d.details, transcript_type: e.target.value as QuestionDetails["transcript_type"] } })} className={inputClass}><option value="texas_ufm">Texas UFM</option><option value="federal">Federal</option><option value="plain_verbatim">Plain Verbatim</option></select></label>
              </div>
              <AssessmentAudioInput setId={set.id} audioId={d.details.audio_id} onUploaded={(audio_id) => editQuestion(d.key, { details: { ...d.details, audio_id } })} onBusy={(value) => setUploading((current) => ({ ...current, [d.key]: value }))} />
              {d.details.task_mode === "proofread" && <label className="block">Transcript to proofread<textarea rows={8} value={d.details.starter_text} maxLength={50000} onChange={(e) => editQuestion(d.key, { details: { ...d.details, starter_text: e.target.value } })} className={`${inputClass} font-mono`} /></label>}
            </div>}
            {!isMcq && <label className="mt-4 block">Marking guide / reference answer (admin only)<textarea rows={4} maxLength={50000} value={d.details.reference_answer} onChange={(e) => editQuestion(d.key, { details: { ...d.details, reference_answer: e.target.value } })} className={inputClass} /></label>}
            {isMcq && <fieldset className="mt-3 space-y-2">
              <legend className="mb-1">Answers. Select the correct one.</legend>
              {d.options.map((option, i) => (
                <div key={i} className="flex items-center gap-3">
                  <input type="radio" name={`correct-${d.key}`} checked={d.correct === i} onChange={() => editQuestion(d.key, { correct: i })} aria-label={`Answer ${LETTERS[i]} is correct`} className="size-4 shrink-0 accent-amber" />
                  <span aria-hidden className="w-4 font-semibold">{LETTERS[i]}</span>
                  <input value={option} maxLength={2000} aria-label={`Answer ${LETTERS[i]}`} onChange={(e) => editQuestion(d.key, { options: d.options.map((o, n) => (n === i ? e.target.value : o)) })}
                    className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-3 py-2" />
                  {d.options.length > 2 && <button type="button" aria-label={`Remove answer ${LETTERS[i]}`} onClick={() => removeOption(d, i)} className="rounded-btn p-1.5 text-muted hover:text-terracotta"><X className="size-4" aria-hidden /></button>}
                </div>
              ))}
              {d.options.length < LETTERS.length && <button type="button" onClick={() => editQuestion(d.key, { options: [...d.options, ""] })} className="font-semibold text-violet hover:underline">Add answer</button>}
            </fieldset>}
          </Card>
        ))}
        <Button type="button" variant="secondary" disabled={drafts.length >= 100} onClick={() => change((all) => [...all, blank()])}><Plus className="size-4" aria-hidden />Add question</Button>
      </fieldset>

      <div className="sticky bottom-3 z-10 space-y-2 rounded-card border border-line bg-surface px-4 py-3 shadow-card">
        <InlineError message={failure} />
        <div className="flex flex-wrap items-center gap-3">
          <p className="mr-auto"><strong>{total}/100</strong> marks · {drafts.length} {drafts.length === 1 ? "question" : "questions"}{dirty && <span className="text-muted"> · Not saved</span>}</p>
          {live ? <Button type="button" variant="secondary" disabled={busy} onClick={() => void deactivate()}>Deactivate</Button> : <>
            {drafts.length > 0 && total !== 100 && <Button type="button" variant="secondary" disabled={busy} onClick={() => { const marks = shareMarks(drafts.length); change((all) => all.map((d, i) => ({ ...d, marks: marks[i] }))); }}>Share marks equally</Button>}
            <Button type="button" variant="secondary" disabled={busy || !dirty} onClick={() => void save(false)}>{busy ? "Saving…" : "Save draft"}</Button>
            <Button type="button" disabled={busy || !drafts.length} onClick={() => void save(true)}>{dirty ? "Save and activate" : "Activate"}</Button>
          </>}
        </div>
      </div>
    </div>
  );
}
