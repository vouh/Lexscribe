"use client";

import Link from "next/link";
import { MediaPlayer } from "@/features/editor/media-player";
import { FORMAT_LABEL } from "@/lib/order-labels";
import { ASSESSMENT_KINDS } from "@/lib/api/admin";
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
      setAnswers(Object.fromEntries(qs.filter((q) => q.question_type === "audio" && q.task_mode === "proofread").map((q) => [q.id, q.starter_text])));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!active) return;
    if (questions?.some((q) => q.question_type !== "mcq" && !answers[q.id]?.trim())) { setErr("Answer every question before submitting."); return; }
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
              {q.question_type === "audio" && <div className="my-3 space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted"><span>{q.task_mode === "proofread" ? "Proofread the transcript" : "Transcribe the recording"} · {FORMAT_LABEL[q.transcript_type ?? ""] ?? q.transcript_type}</span>
                  <Link target="_blank" href={`/formats/${q.transcript_type === "texas_ufm" ? "texas-ufm" : q.transcript_type === "plain_verbatim" ? "plain-verbatim" : "federal"}`} className="font-semibold text-violet">Format guide</Link></div>
                {q.audio && <MediaPlayer media={q.audio} onTime={() => undefined} title={`Question ${qi + 1}`} />}
              </div>}
              {q.question_type !== "mcq" ? <label className="mt-3 block text-sm text-navy">{q.question_type === "audio" ? "Your transcript" : "Your answer"}<textarea
                value={answers[q.id] ?? ""} onChange={(event) => setAnswers((previous) => ({ ...previous, [q.id]: event.target.value }))}
                rows={q.question_type === "audio" ? 16 : 6} maxLength={100000} disabled={busy}
                className={`mt-1 block w-full resize-y rounded-btn border border-line bg-surface px-3 py-3 text-sm text-navy ${q.question_type === "audio" ? "font-mono leading-relaxed" : ""}`} /></label> : <div className="mt-2 space-y-2">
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
              </div>}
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
            {result.status === "pending_review" ? "Waiting for admin marking" : `${result.passed ? "Passed" : "Not passed"} — ${result.score_pct}%`}
          </p>
          <p className="mt-1 text-sm text-muted">
            {result.title_snapshot} · attempt {result.attempt_count}

          </p>
        </Card>
      )}
      <InlineError message={err} />
      <Card>
        <CardTitle action={<Button variant="secondary" onClick={list.reload}>Refresh</Button>}>Assessments</CardTitle>
        {list.data.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No assessments assigned"
            description="When an administrator publishes an onboarding or pre-shift test, it appears here."
          />
        ) : (
          <ul className="divide-y divide-line-neutral">
            {[...list.data].sort((a, b) => Number(b.is_compulsory && !b.passed) - Number(a.is_compulsory && !a.passed)).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-semibold text-navy">{a.title}</p>
                  <p className="text-xs text-muted">
                    {ASSESSMENT_KINDS[a.assessment_type]} · {a.question_count} questions · pass {a.passing_score_pct}%
                    {a.is_timed && a.time_limit_minutes ? ` · ${a.time_limit_minutes} min` : ""}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {a.is_compulsory && <Badge tone={a.passed ? "neutral" : "warning"}>Compulsory</Badge>}
                    {a.pending_review && <Badge tone="warning">Awaiting marking</Badge>}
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
                  {a.pending_review ? "Awaiting marking" : a.can_attempt ? "Take test" : "No attempts left"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
