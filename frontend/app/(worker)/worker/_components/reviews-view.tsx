"use client";

import { useState, type ReactNode } from "react";
import { CircleHelp, Eye, MessageSquareText } from "lucide-react";
import { Bars } from "@/components/ui/bars";
import { Modal } from "@/components/ui/modal";
import { Badge, Button, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";
import { workerApi } from "@/lib/api/worker";
import type { QaReview } from "@/lib/api/worker-types";
import { cn } from "@/lib/utils";
import { dateFmt, errorCategoryLabel, outcomeMeta, taskType } from "@/lib/worker-labels";
import { ScoreTrend } from "./score-trend";

/** The four parts of every review score, in plain words (weights from the 100-point rubric). */
const PARTS = [
  { key: "accuracy", label: "Getting the words right", short: "Right words", weight: 40, hint: "Nothing missed, added or misheard; right speaker" },
  { key: "formatting", label: "Following the format", short: "Format", weight: 25, hint: "Texas page layout, Q/A, punctuation" },
  { key: "verification", label: "Checking against the audio", short: "Audio checks", weight: 20, hint: "Played it all; fixed or flagged unclear parts" },
  { key: "first_pass", label: "Right first time", short: "Right first time", weight: 15, hint: "Little or no rework needed" },
] as const;

/** What a level means for the work you get. */
const LEVELS: Record<string, { name: string; note: string }> = {
  S: { name: "Top level", note: "You can get the most complex jobs." },
  A: { name: "Strong", note: "You get standard jobs first." },
  B: { name: "Developing", note: "You get routine jobs with extra checks." },
  C: { name: "Needs support", note: "You'll get supervised jobs or extra training." },
  provisional: { name: "New", note: "Your level settles after 3 reviewed jobs." },
};

function scoreTone(v: number) {
  return v >= 90 ? "bg-green" : v >= 80 ? "bg-amber" : "bg-terracotta";
}

/** The score covers the last 10 scored reviews, so the graphs use the same ones. */
const WINDOW = 10;

export function ReviewsView() {
  const { data, error, loading, reload } = useResource(() => workerApi.qaFeedback());
  const [help, setHelp] = useState(false);
  const [openReview, setOpenReview] = useState<QaReview | null>(null);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const { quality, reviews } = data;
  const level = LEVELS[quality.tier] ?? LEVELS.provisional;
  const recent = reviews.filter((r) => r.score !== null).slice(0, WINDOW);
  const date = (r: QaReview) => dateFmt.format(new Date(r.created_at));
  const trend = [...recent].reverse().map((r) => ({ id: r.id, date: date(r), score: r.score! }));
  const averages = PARTS.flatMap((part) => {
    const values = recent.map((r) => r[part.key]).filter((v) => v !== null);
    return values.length ? [{ label: part.short, value: Math.round(values.reduce((a, b) => a + b, 0) / values.length) }] : [];
  });
  const counts: Record<string, number> = {};
  for (const r of recent) for (const [kind, n] of Object.entries(r.error_categories)) if (n > 0) counts[kind] = (counts[kind] ?? 0) + n;
  const mistakes = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([kind, value]) => ({ label: errorCategoryLabel[kind] ?? kind, value }));

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button variant="secondary" onClick={() => setHelp(true)}><CircleHelp className="size-4" aria-hidden />How reviews work</Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <Card>
          <CardTitle>Quality score</CardTitle>
          <p className="text-5xl font-bold text-navy">{quality.index ?? "—"}{quality.index !== null && <span className="text-lg font-semibold text-muted"> / 100</span>}</p>
          <div aria-hidden className="mt-4 h-2 rounded-pill bg-violet/20"><div className="h-full rounded-pill bg-violet" style={{ width: `${quality.index ?? 0}%` }} /></div>
          <p className="mt-4 text-sm text-navy">Level: <strong>{level.name}</strong></p>
          <p className="text-xs text-muted">{quality.scored_jobs === 0 ? "No reviewed jobs yet" : `From your last ${quality.scored_jobs} reviewed ${quality.scored_jobs === 1 ? "job" : "jobs"}`}</p>
        </Card>
        <Card>
          <CardTitle>Score over time</CardTitle>
          {trend.length ? <ScoreTrend points={trend} /> : <NoData>Your scores will be plotted here.</NoData>}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Average by skill</CardTitle>
          {averages.length ? <Bars items={averages} max={100} /> : <NoData>Shows which skills are strongest.</NoData>}
        </Card>
        <Card>
          <CardTitle>Most common mistakes</CardTitle>
          {mistakes.length ? <Bars items={mistakes} /> : <NoData>{recent.length ? "No mistakes recorded. Well done." : "Shows what to work on."}</NoData>}
        </Card>
      </div>

      <Card>
        <CardTitle>Reviews</CardTitle>
        {reviews.length === 0 ? <EmptyState icon={MessageSquareText} title="No reviews yet" description="" /> : (
          <ul className="divide-y divide-line-neutral">
            {reviews.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0 flex-1 text-sm font-semibold text-navy">{taskType(r.role)}<span className="block text-xs font-normal text-muted">{date(r)}</span></span>
                <Badge tone={outcomeMeta[r.outcome].tone}>{outcomeMeta[r.outcome].label}</Badge>
                <span className="w-10 text-right text-lg font-bold text-navy tabular-nums">{r.score ?? "—"}</span>
                <Button variant="secondary" className="px-3 py-2 text-xs" aria-label={`View review from ${date(r)}`} onClick={() => setOpenReview(r)}><Eye className="size-4" aria-hidden />View</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {help && <ScoringHelp onClose={() => setHelp(false)} />}
      {openReview && <Modal title={`${taskType(openReview.role)} review`} subtitle={`Reviewed ${date(openReview)}`} onClose={() => setOpenReview(null)}><ReviewDetails review={openReview} /></Modal>}
    </div>
  );
}

function NoData({ children }: { children: ReactNode }) {
  return <p className="grid min-h-32 place-items-center rounded-btn bg-skeleton px-4 text-center text-sm text-muted">{children}</p>;
}

function ScoringHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="How reviews work" subtitle="A proofreader scores each transcript out of 100." onClose={onClose}>
      <ul className="space-y-3 text-sm">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-start justify-between gap-4">
            <span><span className="font-semibold">{p.label}</span><span className="block text-xs text-muted">{p.hint}</span></span>
            <span className="shrink-0 rounded-pill bg-cream px-2.5 py-0.5 text-xs font-semibold">{p.weight}%</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded-btn bg-warning-tint px-3 py-2.5 text-sm text-warning-ink">A serious error (missing or invented testimony, wrong speaker) always sends the job back, whatever the score.</p>
      <h3 className="mt-6 mb-2 text-sm font-bold">Levels</h3>
      <p className="mb-3 text-xs text-muted">Your quality score is the average of your last {WINDOW} reviewed jobs. It sets your level.</p>
      <dl className="space-y-2 text-sm">{Object.values(LEVELS).map((l) => <div key={l.name} className="grid grid-cols-[7.5rem_1fr] gap-3"><dt className="font-semibold">{l.name}</dt><dd className="text-muted">{l.note}</dd></div>)}</dl>
    </Modal>
  );
}

function ReviewDetails({ review: r }: { review: QaReview }) {
  const fixes = Object.entries(r.error_categories).filter(([, n]) => n > 0);
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Badge tone={outcomeMeta[r.outcome].tone}>{outcomeMeta[r.outcome].label}</Badge>
        <p className="text-3xl font-bold text-navy">{r.score ?? "—"}{r.score !== null && <span className="text-sm font-semibold text-muted"> / 100</span>}</p>
      </div>

      <div className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {PARTS.map((p) => {
          const v = r[p.key];
          return (
            <div key={p.key}>
              <div className="flex justify-between text-xs">
                <span className="text-navy-soft">{p.label}</span>
                <span className="font-semibold text-navy">{v === null ? "Not scored" : v}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-pill bg-line-neutral">
                {v !== null && (
                  <div className={cn("h-full rounded-pill", scoreTone(v))} style={{ width: `${Math.min(100, v)}%` }} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(fixes.length > 0 || r.critical_errors > 0) && (
        <div className="mt-4 rounded-btn bg-cream px-4 py-3 text-sm">
          <p className="font-semibold text-navy">What to fix</p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-navy-soft">
            {r.critical_errors > 0 && (
              <li className="font-semibold text-error">
                {r.critical_errors} serious error{r.critical_errors === 1 ? "" : "s"}
              </li>
            )}
            {fixes.map(([k, n]) => (
              <li key={k}>
                {errorCategoryLabel[k] ?? k} <span className="text-muted">×{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {r.notes && (
        <blockquote className="mt-4 border-l-4 border-amber pl-3 text-sm text-navy-soft">
          <span className="block text-xs font-semibold uppercase tracking-wider text-muted">Proofreader&apos;s note</span>
          {r.notes}
        </blockquote>
      )}
    </>
  );
}
