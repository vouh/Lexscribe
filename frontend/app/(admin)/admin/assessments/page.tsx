"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Plus } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { ASSESSMENT_TYPES as CATEGORIES, ASSESSMENT_KINDS, adminApi, type AssessmentSet } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";

export default function AdminAssessmentsPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.assessments());
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function update(s: AssessmentSet, patch: Partial<AssessmentSet>) {
    setBusy(s.id); setFailure(null);
    try {
      await adminApi.updateAssessment(s.id, {
        title: s.title,
        category: s.category,
        assessment_type: s.assessment_type,
        description: s.description,
        instructions: s.instructions,
        passing_score_pct: s.passing_score_pct,
        is_timed: s.is_timed,
        time_limit_minutes: s.time_limit_minutes,
        is_active: s.is_active,
        is_compulsory: s.is_compulsory,
        allow_retakes: s.allow_retakes,
        max_attempts: s.max_attempts,
        ...patch,
      });
      reload();
    } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(null); }
  }

  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-3">
        <Link href="/admin/assessments/scores" className="inline-flex items-center rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy">Review submissions</Link>
        <Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />Build assessment</Button>
      </div>
      <InlineError message={failure} />
      <Card>
        {data.length === 0 ? <EmptyState icon={ClipboardList} title="No assessments yet" description="" /> : (
          <ul className="divide-y divide-line-neutral">
            {data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-semibold break-words text-navy">{s.title}</p>
                  <p className="text-xs text-muted">{ASSESSMENT_KINDS[s.assessment_type]} · {CATEGORIES[s.category] ?? s.category} · {s.question_count} {s.question_count === 1 ? "question" : "questions"} · {s.marks_total}/100 marks · Pass mark {s.passing_score_pct}%</p>
                </div>
                {s.is_compulsory && <Badge tone="warning">Compulsory</Badge>}
                <Badge tone={s.is_active ? "success" : "neutral"}>{s.is_active ? "Active" : "Draft"}</Badge>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" className="px-3 py-2 text-xs" disabled={busy === s.id} aria-label={`Make ${s.title} ${s.is_compulsory ? "optional" : "compulsory"}`} onClick={() => void update(s, { is_compulsory: !s.is_compulsory })}>{s.is_compulsory ? "Make optional" : "Make compulsory"}</Button>
                  <Button variant="secondary" className="px-3 py-2 text-xs" disabled={busy === s.id || (!s.is_active && s.marks_total !== 100)} title={!s.is_active && s.marks_total !== 100 ? "Add questions worth 100 marks first" : undefined} aria-label={`${s.is_active ? "Deactivate" : "Activate"} ${s.title}`} onClick={() => void update(s, { is_active: !s.is_active })}>{s.is_active ? "Deactivate" : "Activate"}</Button>
                  <Link href={`/admin/assessments/${s.id}`} aria-label={`Open the builder for ${s.title}`} className="inline-flex items-center rounded-btn border border-line px-3 py-2 text-xs font-semibold text-navy hover:bg-cream">Open builder</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {adding && <NewAssessment onClose={() => setAdding(false)} />}
    </div>
  );
}

function NewAssessment({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("training");
  const [kind, setKind] = useState<AssessmentSet["assessment_type"]>("mcq");
  const [passMark, setPassMark] = useState("70");
  const [compulsory, setCompulsory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFailure(null);
    try {
      const made = await adminApi.createAssessment({
        title: title.trim(),
        category,
        assessment_type: kind,
        description: "",
        instructions: "",
        passing_score_pct: Number(passMark),
        is_compulsory: compulsory,
        is_timed: category === "preshift",
        time_limit_minutes: category === "preshift" ? 15 : null,
        is_active: false,
        allow_retakes: true,
        max_attempts: 3,
      });
      router.push(`/admin/assessments/${made.id}`);
    } catch (e) { setFailure(errorMessage(e)); setBusy(false); }
  }

  return (
    <Modal title="Build assessment" subtitle="Next, add your questions in the builder." onClose={onClose}>
      <form onSubmit={create} className="space-y-4 text-sm">
        <label className="block font-semibold">Title<input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pre-shift Texas UFM" className={inputClass} /></label>
        <label className="block font-semibold">Assessment type<select value={kind} onChange={(e) => setKind(e.target.value as AssessmentSet["assessment_type"])} className={inputClass}>
          {Object.entries(ASSESSMENT_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="block font-semibold">Purpose<select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
          {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="block font-semibold">Pass mark (%)<input type="number" required min={1} max={100} value={passMark} onChange={(e) => setPassMark(e.target.value)} className={inputClass} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={compulsory} onChange={(e) => setCompulsory(e.target.checked)} />Compulsory: workers must pass it before they can work</label>
        <InlineError message={failure} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !title.trim()}>{busy ? "Opening…" : "Open builder"}</Button>
        </div>
      </form>
    </Modal>
  );
}
