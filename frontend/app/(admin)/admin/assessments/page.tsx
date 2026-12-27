"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Plus } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi, type AssessmentSet } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";

const CATEGORIES: Record<string, string> = { preshift: "Pre-shift", onboarding: "Onboarding", training: "Training" };

export default function AdminAssessmentsPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.assessments());
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function toggleActive(s: AssessmentSet) {
    setBusy(s.id); setFailure(null);
    try {
      await adminApi.updateAssessment(s.id, {
        title: s.title,
        category: s.category,
        description: s.description,
        instructions: s.instructions,
        passing_score_pct: s.passing_score_pct,
        is_timed: s.is_timed,
        time_limit_minutes: s.time_limit_minutes,
        is_active: !s.is_active,
        allow_retakes: s.allow_retakes,
        max_attempts: s.max_attempts,
      });
      reload();
    } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(null); }
  }

  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />New assessment</Button>
      </div>
      <InlineError message={failure} />
      <Card>
        {data.length === 0 ? <EmptyState icon={ClipboardList} title="No assessments yet" description="" /> : (
          <ul className="divide-y divide-line-neutral">
            {data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-semibold break-words text-navy">{s.title}</p>
                  <p className="text-xs text-muted">{CATEGORIES[s.category] ?? s.category} · {s.question_count} {s.question_count === 1 ? "question" : "questions"} · {s.marks_total}/100 marks</p>
                </div>
                <Badge tone={s.is_active ? "success" : "neutral"}>{s.is_active ? "Active" : "Draft"}</Badge>
                <div className="flex gap-2">
                  <Button variant="secondary" className="px-3 py-2 text-xs" disabled={busy === s.id || (!s.is_active && s.marks_total !== 100)} title={!s.is_active && s.marks_total !== 100 ? "Add questions worth 100 marks first" : undefined} aria-label={`${s.is_active ? "Deactivate" : "Activate"} ${s.title}`} onClick={() => void toggleActive(s)}>{s.is_active ? "Deactivate" : "Activate"}</Button>
                  <Link href={`/admin/assessments/${s.id}`} aria-label={`Edit questions for ${s.title}`} className="inline-flex items-center rounded-btn border border-line px-3 py-2 text-xs font-semibold text-navy hover:bg-cream">Edit questions</Link>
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
  const [category, setCategory] = useState("preshift");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFailure(null);
    try {
      const made = await adminApi.createAssessment({
        title: title.trim(),
        category,
        description: "",
        instructions: "",
        passing_score_pct: 70,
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
    <Modal title="New assessment" subtitle="Next, add questions worth 100 marks in total, then activate it." onClose={onClose}>
      <form onSubmit={create} className="space-y-4 text-sm">
        <label className="block font-semibold">Title<input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pre-shift Texas UFM" className={inputClass} /></label>
        <label className="block font-semibold">Type<select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
          {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <InlineError message={failure} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !title.trim()}>{busy ? "Creating…" : "Create"}</Button>
        </div>
      </form>
    </Modal>
  );
}
