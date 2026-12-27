"use client";

import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Badge, Button, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { errorMessage, workerApi } from "@/lib/api/worker";
import type { AssessmentQuestion, AvailableAssessment, McqResult } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";

function optionKey(opt: AssessmentQuestion["options"][number], i: number): string {
  if (typeof opt === "string") return String.fromCharCode(65 + i);
  return String(opt.key ?? String.fromCharCode(65 + i));
}

function optionLabel(opt: AssessmentQuestion["options"][number], i: number): string {
  if (typeof opt === "string") return opt;
  return String(opt.label ?? opt.key ?? `Option ${i + 1}`);
}

export function AssessmentsView() {
  const list = useResource(() => workerApi.assessmentsAvailable());
  const [active, setActive] = useState<AvailableAssessment | null>(null);
  const [questions, setQuestions] = useState<AssessmentQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<McqResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function start(a: AvailableAssessment) {
    setErr(null);
    setResult(null);
    setBusy(true);
    try {
      const qs = await workerApi.assessmentTake(a.id);
      setActive(a);
      setQuestions(qs);
      setAnswers({});
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!active) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await workerApi.assessmentSubmit(active.id, answers);
      setResult(r);
      setQuestions(null);
      list.reload();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (list.loading && !list.data) return <LoadingCard rows={4} />;
  if (list.error || !list.data) return <ErrorCard error={list.error} onRetry={list.reload} />;

  if (questions && active) {
    return (
      <Card>
        <CardTitle>{active.title}</CardTitle>
        <p className="mb-4 text-sm text-muted">{active.instructions || active.description}</p>
        <InlineError message={err} />
        <ol className="space-y-6">
          {questions.map((q, qi) => (
            <li key={q.id}>
              <p className="font-semibold text-navy">
                {qi + 1}. {q.prompt}{" "}
                <span className="text-xs font-normal text-muted">({q.marks} marks)</span>
              </p>
              <div className="mt-2 space-y-2">
                {q.options.map((opt, i) => {
                  const key = optionKey(opt, i);
                  return (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center gap-2 rounded-btn border border-line px-3 py-2 text-sm has-[:checked]:border-amber has-[:checked]:bg-cream"
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={answers[q.id] === key}
                        onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: key }))}
                        className="accent-amber"
                      />
                      {optionLabel(opt, i)}
                    </label>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex gap-3">
          <Button onClick={() => void submit()} disabled={busy}>
            {busy ? "Submitting…" : "Submit answers"}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setQuestions(null);
              setActive(null);
            }}
          >
            Cancel
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {result && (
        <Card className="border-amber/40 bg-cream/40">
          <p className="font-display text-xl font-bold text-navy">
            {result.passed ? "Passed" : "Not passed"} — {result.score_pct}%
          </p>
          <p className="mt-1 text-sm text-muted">
            {result.title_snapshot} · attempt {result.attempt_count}
            {result.passed
              ? " · Pre-shift / onboarding gate updated when category applies."
              : " · Retake if your remaining attempts allow."}
          </p>
        </Card>
      )}
      <InlineError message={err} />
      <Card>
        <CardTitle>Available assessments</CardTitle>
        {list.data.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No assessments assigned"
            description="When an administrator publishes an onboarding or pre-shift test, it appears here."
          />
        ) : (
          <ul className="divide-y divide-line-neutral">
            {list.data.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-semibold text-navy">{a.title}</p>
                  <p className="text-xs text-muted">
                    {a.category} · {a.question_count} questions · pass {a.passing_score_pct}%
                    {a.is_timed && a.time_limit_minutes ? ` · ${a.time_limit_minutes} min` : ""}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {a.passed != null && (
                      <Badge tone={a.passed ? "success" : "error"}>{a.passed ? "Passed" : "Failed"}</Badge>
                    )}
                    {a.best_score_pct != null && (
                      <Badge tone="neutral">Best {a.best_score_pct}%</Badge>
                    )}
                    <Badge tone="info">
                      {a.attempts}/{a.max_attempts} attempts
                    </Badge>
                  </div>
                </div>
                <Button
                  disabled={!a.can_attempt || busy}
                  onClick={() => void start(a)}
                  title={a.attempt_blocked_reason ?? undefined}
                >
                  {a.can_attempt ? "Take test" : "No attempts left"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
