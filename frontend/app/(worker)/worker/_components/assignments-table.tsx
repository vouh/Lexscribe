"use client";

import Link from "next/link";
import { useState } from "react";
import { Inbox, ShieldAlert } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { formatDuration } from "@/lib/utils";
import { errorMessage, notifyAssignmentsChanged, workerApi } from "@/lib/api/worker";
import { caseTypeLabel, dueFmt, statusMeta, transcriptTypeLabel, taskType } from "@/lib/worker-labels";
import { InlineError } from "@/components/ui/states";
import type { Assignment } from "@/lib/api/worker-types";

export function AssignmentsTable({
  rows,
  onChange,
  emptyTitle = "No assignments yet",
  emptyDescription = "New offers matched to your skills and clearance appear here.",
}: {
  rows: Assignment[];
  onChange?: (updated: Assignment) => void;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [error, setError] = useState<string | null>(null);

  if (rows.length === 0) {
    return <EmptyState icon={Inbox} title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <>
      <InlineError message={error} />
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-skeleton text-navy">
            <tr>
              {["Matter", "Case / Format", "Task type", "Audio", "Low-conf.", "Status", "Due (CT)", ""].map((h) => (
                <th key={h} scope="col" className="px-5 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="border-t border-line-neutral text-navy hover:bg-cream/50">
                <td className="px-5 py-3 text-[13px] font-medium">
                  <span className="flex items-center gap-1.5">
                    {a.order.matter_name || caseTypeLabel[a.order.case_type]}
                    {a.contains_sensitive && (
                      <ShieldAlert className="size-4 text-terracotta" aria-label="Contains sensitive data" />
                    )}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <span className="block">{caseTypeLabel[a.order.case_type]}</span>
                  <span className="text-xs text-muted">
                    {transcriptTypeLabel[a.order.transcript_type]}
                    {a.order.certification_required && " · Certified"}
                  </span>
                </td>
                <td className="px-5 py-3 capitalize">{taskType(a.role)}</td>
                <td className="px-5 py-3">{formatDuration(a.audio_seconds)}</td>
                <td className="px-5 py-3">
                  <span className={a.low_confidence_segments > 15 ? "font-semibold text-terracotta" : ""}>
                    {a.low_confidence_segments}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <Badge tone={statusMeta[a.status].tone}>{statusMeta[a.status].label}</Badge>
                </td>
                <td className="px-5 py-3 whitespace-nowrap">{dueFmt.format(new Date(a.due_at))}</td>
                <td className="px-5 py-3 text-right">
                  <AssignmentAction a={a} onChange={onChange} onError={setError} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function AssignmentAction({
  a,
  onChange,
  onError,
}: {
  a: Assignment;
  onChange?: (updated: Assignment) => void;
  onError: (message: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const cls = "text-sm font-semibold text-violet hover:underline whitespace-nowrap disabled:opacity-50";

  async function run(action: () => Promise<Assignment>) {
    setBusy(true);
    onError(null);
    try {
      onChange?.(await action());
      notifyAssignmentsChanged();
    } catch (e) {
      onError(`${a.order.matter_name || caseTypeLabel[a.order.case_type]}: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  }

  // Open to every qualified worker: claiming asks the admin for approval.
  if (a.available_to_claim) {
    return (
      <button type="button" className={cls} disabled={busy} onClick={() => run(() => workerApi.claimTask(a.id))}>
        {busy ? "Claiming…" : "Claim"}
      </button>
    );
  }

  switch (a.status) {
    case "offered":
      if (declining) {
        return (
          <form
            className="flex items-center justify-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => workerApi.decline(a.id, reason.trim()));
            }}
          >
            <input
              autoFocus
              aria-label={`Reason for declining ${a.order.matter_name || caseTypeLabel[a.order.case_type]}`}
              placeholder="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setDeclining(false)}
              className="w-40 rounded-btn border border-line bg-surface px-2 py-1 text-sm"
            />
            <button type="submit" className={cls} disabled={busy || reason.trim().length < 3}>
              Decline
            </button>
            <button type="button" className="text-sm text-muted hover:underline" onClick={() => setDeclining(false)}>
              Cancel
            </button>
          </form>
        );
      }
      return (
        <span className="flex justify-end gap-4">
          <button type="button" className={cls} disabled={busy} onClick={() => run(() => workerApi.accept(a.id))}>
            {busy ? "Accepting…" : "Accept"}
          </button>
          <button
            type="button"
            className="text-sm font-semibold text-muted hover:underline disabled:opacity-50"
            disabled={busy}
            onClick={() => setDeclining(true)}
          >
            Decline
          </button>
        </span>
      );
    case "in_progress":
    case "returned":
      return (
        <Link href={`/worker/workspace?assignment=${a.id}`} className={cls}>
          Open editor
        </Link>
      );
    case "submitted_qa":
    case "completed":
      return (
        <Link href={`/worker/workspace?assignment=${a.id}`} className="text-sm text-muted hover:underline">
          View
        </Link>
      );
    case "waiting_approval":
      return <span className="text-sm font-medium text-warning-ink">Waiting for approval</span>;
    default:
      return <span className="text-muted">—</span>;
  }
}
