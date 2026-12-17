"use client";

import { MessageSquareText, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState, IconTile } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";
import { workerApi } from "@/lib/api/worker";
import type { QaReview } from "@/lib/api/worker-types";
import { cn } from "@/lib/utils";
import { dateFmt, errorCategoryLabel, outcomeMeta } from "@/lib/worker-labels";

/** The four parts of every review score, in plain words (weights from the 100-point rubric). */
const PARTS = [
  { key: "accuracy", label: "Getting the words right", weight: 40, hint: "Nothing missed, added or misheard; right speaker" },
  { key: "formatting", label: "Following the format", weight: 25, hint: "Texas page layout, Q/A, punctuation" },
  { key: "verification", label: "Checking against the audio", weight: 20, hint: "Played it all; fixed or flagged unclear parts" },
  { key: "first_pass", label: "Right first time", weight: 15, hint: "Little or no rework needed" },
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

export function ReviewsView() {
  const { data, error, loading, reload } = useResource(() => workerApi.qaFeedback());
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const { quality, reviews } = data;
  const level = LEVELS[quality.tier] ?? LEVELS.provisional;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <Card className="flex items-start gap-5">
          <IconTile icon={ShieldCheck} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-navy">Your quality score</p>
            <p className="font-display text-4xl font-bold text-navy">
              {quality.index ?? "—"}
              {quality.index !== null && <span className="text-lg font-semibold text-muted"> / 100</span>}
            </p>
            <p className="mt-1 text-sm text-navy-soft">
              {quality.index === null
                ? "You don't have a score yet. It appears after your first reviewed transcript."
                : `Average of your last ${quality.scored_jobs} reviewed job${quality.scored_jobs === 1 ? "" : "s"} (up to 10).`}
            </p>
            <p className="mt-3 text-sm">
              <span className="font-semibold text-navy">Level: {level.name}.</span>{" "}
              <span className="text-navy-soft">{level.note}</span>
            </p>
          </div>
        </Card>

        <Card>
          <CardTitle>How each review is scored</CardTitle>
          <ul className="space-y-2.5 text-sm">
            {PARTS.map((p) => (
              <li key={p.key} className="flex items-start justify-between gap-4">
                <span>
                  <span className="font-semibold text-navy">{p.label}</span>
                  <span className="block text-xs text-muted">{p.hint}</span>
                </span>
                <span className="shrink-0 rounded-pill bg-cream px-2.5 py-0.5 text-xs font-semibold text-navy">
                  {p.weight}%
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">
            A serious error (missing or invented testimony, wrong speaker) always sends the job back, whatever the score.
          </p>
        </Card>
      </div>

      <section>
        <h2 className="mb-3 font-display text-lg font-semibold text-navy">Reviews of your work</h2>
        {reviews.length === 0 ? (
          <Card>
            <EmptyState
              icon={MessageSquareText}
              title="No reviews yet"
              description="When a proofreader checks one of your transcripts, their score and comments show up here."
            />
          </Card>
        ) : (
          <div className="space-y-4">
            {reviews.map((r) => (
              <ReviewCard key={r.id} review={r} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ReviewCard({ review: r }: { review: QaReview }) {
  const fixes = Object.entries(r.error_categories).filter(([, n]) => n > 0);
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[13px] font-medium text-navy">{r.order_reference}</p>
          <p className="text-xs text-muted">Reviewed {dateFmt.format(new Date(r.created_at))}</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone={outcomeMeta[r.outcome].tone}>{outcomeMeta[r.outcome].label}</Badge>
          <p className="font-display text-2xl font-bold text-navy">
            {r.score ?? "—"}
            {r.score !== null && <span className="text-sm font-semibold text-muted"> / 100</span>}
          </p>
        </div>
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
    </Card>
  );
}
