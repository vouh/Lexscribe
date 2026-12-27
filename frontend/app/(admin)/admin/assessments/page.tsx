"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Card, CardTitle, Button, Badge, EmptyState } from "@/components/ui/primitives";
import { adminApi, type AssessmentSet } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { ClipboardList } from "lucide-react";
import { api } from "@/lib/api/client";

export default function AdminAssessmentsPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.assessments());
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("preshift");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await adminApi.createAssessment({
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
      setTitle("");
      reload();
    } catch {
      setErr("Could not create assessment.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(s: AssessmentSet) {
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
    } catch {
      setErr("Could not update assessment.");
    }
  }

  return (
    <>
      <div className="mb-8 flex flex-wrap items-start justify-end gap-4">
        <Button variant="secondary" disabled={busy} onClick={async () => {
          setBusy(true); setErr(null);
          try {
            const bank = await api<{id: string}>("/admin/assessments/from-rules", { method: "POST" });
            window.location.assign(`/admin/assessments/${bank.id}`);
          } catch { setErr("Could not generate the format onboarding bank."); }
          finally { setBusy(false); }
        }}>Generate format onboarding</Button>
        <Link href="/admin/assessments/scores" className="text-sm font-semibold text-violet hover:underline">
          View scores
        </Link>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card>
          <CardTitle>Question banks</CardTitle>
          {loading && !data ? (
            <LoadingCard rows={3} />
          ) : error || !data ? (
            <ErrorCard error={error} onRetry={reload} />
          ) : data.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No assessments yet"
              description="Create an onboarding or pre-shift set, add questions whose marks total 100, then activate."
            />
          ) : (
            <ul className="divide-y divide-line-neutral">
              {data.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="font-semibold text-navy">{s.title}</p>
                    <p className="text-xs text-muted">
                      {s.category} · {s.question_count} questions · marks {s.marks_total} · {s.result_count}{" "}
                      results
                    </p>
                    <div className="mt-1 flex gap-2">
                      <Badge tone={s.is_active ? "success" : "neutral"}>
                        {s.is_active ? "Active" : "Draft"}
                      </Badge>
                      <Badge tone={s.marks_total === 100 ? "success" : "warning"}>
                        {s.marks_total === 100 ? "Ready" : "Marks ≠ 100"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => void toggleActive(s)}>
                      {s.is_active ? "Deactivate" : "Activate"}
                    </Button>
                    <Link
                      href={`/admin/assessments/${s.id}`}
                      className="inline-flex items-center rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy hover:bg-cream"
                    >
                      Edit questions
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>New assessment</CardTitle>
          <form onSubmit={create} className="space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-btn border border-line px-3 py-2"
                placeholder="Pre-shift Texas UFM"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-btn border border-line px-3 py-2"
              >
                <option value="preshift">preshift</option>
                <option value="onboarding">onboarding</option>
                <option value="training">training</option>
              </select>
            </label>
            <InlineError message={err} />
            <Button type="submit" disabled={busy || !title.trim()}>
              {busy ? "Creating…" : "Create draft"}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
