"use client";

import Link from "next/link";
import { CircleCheck, FileAudio } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";
import { workerApi } from "@/lib/api/worker";
import { caseTypeLabel, dateFmt, statusMeta, SUBMITTED_RECENT_DAYS, transcriptTypeLabel } from "@/lib/worker-labels";
import type { Assignment } from "@/lib/api/worker-types";

const PROOFREAD_ACTIVE = new Set(["offered", "waiting_approval", "in_progress", "returned"]);

function isRecentSubmission(assignment: Assignment, cutoffMs: number) {
  if (!assignment.submitted_at) return false;
  return new Date(assignment.submitted_at).getTime() >= cutoffMs;
}

export function SubmittedView() {
  const { data, error, loading, reload } = useResource(() => workerApi.assignments());
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const cutoffMs = Date.now() - SUBMITTED_RECENT_DAYS * 24 * 60 * 60 * 1000;
  const byId = new Map<string, Assignment>();

  for (const assignment of data) {
    const recentMine = isRecentSubmission(assignment, cutoffMs);
    const proofreadQueue =
      assignment.role === "proofreader" && PROOFREAD_ACTIVE.has(assignment.status);
    if (recentMine || proofreadQueue) byId.set(assignment.id, assignment);
  }

  const rows = [...byId.values()].sort((a, b) => {
    const aTime = new Date(a.submitted_at ?? a.due_at).getTime();
    const bTime = new Date(b.submitted_at ?? b.due_at).getTime();
    return bTime - aTime;
  });

  return (
    <div className="space-y-5">
      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={CircleCheck}
            title="No recent submissions"
            description={`Proofreading work and submissions from the last ${SUBMITTED_RECENT_DAYS} days appear here. Older items move to Work History.`}
          />
        </Card>
      ) : (
        <div className="flex w-full flex-col gap-4">
          {rows.map((assignment) => {
            const status = statusMeta[assignment.status];
            const href = `/worker/workspace?assignment=${encodeURIComponent(assignment.id)}`;
            const isProofread = assignment.role === "proofreader";
            return (
              <Card key={assignment.id} className="flex w-full flex-col gap-4 sm:flex-row sm:items-stretch sm:justify-between">
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                        {isProofread ? "Proofreading" : "Submitted"}
                      </p>
                      <p className="mt-1 font-mono text-xs text-muted">{assignment.order.reference}</p>
                      <h2 className="mt-1 font-display text-xl font-semibold text-navy">
                        {assignment.order.matter_name || caseTypeLabel[assignment.order.case_type]}
                      </h2>
                    </div>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-navy-soft">
                    <FileAudio className="size-4 shrink-0 text-muted" />
                    <span>{transcriptTypeLabel[assignment.order.transcript_type]}</span>
                    {assignment.submitted_at && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Submitted {dateFmt.format(new Date(assignment.submitted_at))}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-row items-center gap-3 border-t border-line-neutral pt-4 sm:flex-col sm:items-end sm:justify-center sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
                  <Link href={href} className="text-sm font-semibold text-violet hover:underline">
                    {isProofread ? "Open review" : "View submission"}
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
