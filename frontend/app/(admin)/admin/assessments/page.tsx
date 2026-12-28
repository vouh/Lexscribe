"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ClipboardList, Settings } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { ASSESSMENT_TYPES as CATEGORIES, ASSESSMENT_KINDS, adminApi, type AssessmentSet } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { Can } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";
import { SettingsDialog } from "./_components/settings-dialog";

export default function AdminAssessmentsPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.assessments());
  const show = useSearchParams().get("show");
  const [editing, setEditing] = useState<AssessmentSet | null>(null);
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

  const shown = data.filter((s) => (show === "compulsory" ? s.is_compulsory : show === "drafts" ? !s.is_active : true));
  const empty = !data.length ? "No assessments yet" : show === "compulsory" ? "No compulsory assessments" : "No drafts";

  return (
    <div className="space-y-4">
      <InlineError message={failure} />
      <Card>
        {shown.length === 0 ? <EmptyState icon={ClipboardList} title={empty} description="" /> : (
          <ul className="divide-y divide-line-neutral">
            {shown.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-semibold break-words text-navy">{s.title}</p>
                  <p className="text-xs text-muted">{ASSESSMENT_KINDS[s.assessment_type]} · {CATEGORIES[s.category] ?? s.category} · {s.question_count} {s.question_count === 1 ? "question" : "questions"} · {s.marks_total}/100 marks · Pass mark {s.passing_score_pct}%</p>
                </div>
                {s.is_compulsory && <Badge tone="warning">Compulsory</Badge>}
                <Badge tone={s.is_active ? "success" : "neutral"}>{s.is_active ? "Active" : "Draft"}</Badge>
                <div className="flex flex-wrap gap-2">
                  <Can need="assessments.edit"><Button variant="secondary" className="px-3 py-2 text-xs" disabled={busy === s.id} aria-label={`Settings for ${s.title}`} onClick={() => setEditing(s)}><Settings className="size-3.5" aria-hidden />Settings</Button>
                  <Button variant="secondary" className="px-3 py-2 text-xs" disabled={busy === s.id || (!s.is_active && s.marks_total !== 100)} title={!s.is_active && s.marks_total !== 100 ? "Add questions worth 100 marks first" : undefined} aria-label={`${s.is_active ? "Deactivate" : "Activate"} ${s.title}`} onClick={() => void update(s, { is_active: !s.is_active })}>{s.is_active ? "Deactivate" : "Activate"}</Button></Can>
                  <Link href={`/admin/assessments/${s.id}`} aria-label={`Open the builder for ${s.title}`} className="inline-flex items-center rounded-btn border border-line px-3 py-2 text-xs font-semibold text-navy hover:bg-cream">Questions</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {editing && <SettingsDialog set={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </div>
  );
}
