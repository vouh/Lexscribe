"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Globe, UserPlus, X } from "lucide-react";
import { Badge, Button } from "@/components/ui/primitives";
import { ErrorState, InlineError, LoadingRows } from "@/components/ui/states";
import { adminApi, type AdminTask, type TaskPerson } from "@/lib/api/admin";
import { errorMessage } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";
import { OrderStageControl } from "@/components/production/order-stage-control";
import { PushToClient } from "@/components/production/push-to-client";
import { stageInfo } from "@/lib/order-labels";
import { caseTypeLabel, statusMeta, transcriptTypeLabel, taskType } from "@/lib/worker-labels";
import { formatCurrency } from "@/lib/utils";

const words = (value: string) => value.replaceAll("_", " ");
const titleOf = (task: AdminTask) => task.order.matter_name || caseTypeLabel[task.order.case_type];

/** What an admin should read for a task's state; claims and final review matter more than the raw status. */
export function TaskStatus({ task }: { task: AdminTask }) {
  if (task.claim_count) return <Badge tone="warning">{task.claim_count === 1 ? "1 claim to review" : `${task.claim_count} claims to review`}</Badge>;
  if (task.role === "proofreader" && task.status === "submitted_qa") return <Badge tone="warning">Awaiting admin</Badge>;
  if (task.status === "offered") return <Badge tone="info">{task.worker_id ? "Assigned, not started" : "Open to claim"}</Badge>;
  return <Badge tone={statusMeta[task.status].tone}>{statusMeta[task.status].label}</Badge>;
}

function Modal({ title, subtitle, onClose, children, wide = false }: { title: string; subtitle: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="task-dialog-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={`fixed inset-0 m-auto w-[calc(100%-2rem)] overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45 ${wide ? "max-h-[94dvh] max-w-none" : "max-h-[88dvh] max-w-2xl"}`}>
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
        <div className="min-w-0"><h2 id="task-dialog-title" className="font-display text-xl font-semibold">{title}</h2><p className="mt-0.5 text-sm break-words text-muted">{subtitle}</p></div>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream"><X className="size-5" /></button>
      </div>
      <div className={wide ? "space-y-4 p-4 sm:p-5" : "space-y-6 p-5"}>{children}</div>
    </dialog>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-3 text-sm font-bold text-navy">{children}</h3>;
const linkClass = "text-sm font-semibold text-violet hover:underline";

export function TaskDetailsDialog({ task, onClose, onActions }: { task: AdminTask; onClose: () => void; onActions: () => void }) {
  const { order } = task;
  const yesNo = (value?: boolean) => (value ? "Yes" : "No");
  const facts: [string, string][] = [
    ["Client", task.client_name || "Not recorded"],
    ["Stage", task.stage ? stageInfo(task.stage).label : "Not recorded"],
    ["Worker", task.worker_name || task.worker_email || "Nobody yet"],
    ["Task type", taskType(task.role)],
    ["Pay", formatCurrency(task.estimated_pay, task.pay_currency)],
    ["Due", new Date(task.due_at).toLocaleString()],
    ["Visible to workers", task.published ? "Yes, published" : "No, unpublished"],
    ["Format", transcriptTypeLabel[order.transcript_type]],
    ["Case type", caseTypeLabel[order.case_type]],
    ["Proceeding", order.proceeding_type ? words(order.proceeding_type) : "Not recorded"],
    ["Turnaround", words(order.delivery_tier)],
    ["Verbatim", order.verbatim_mode === "true" ? "True verbatim" : "Clean verbatim"],
    ["Timestamps", yesNo(order.timestamps_required)],
    ...(order.redacted_copy_required ? [["Redacted copy", "Required"] as [string, string]] : []),
    ["AI draft allowed", yesNo(order.ai_authorized)],
  ];
  return (
    <Modal title={titleOf(task)} subtitle={order.reference} onClose={onClose}>
      <TaskStatus task={task} />
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
        {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-semibold break-words first-letter:uppercase">{value}</dd></div>)}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line-neutral pt-5">
        <Link href={`/admin/orders/${order.id}`} className={linkClass}>View full order</Link>
        <Button onClick={onActions}>Actions</Button>
      </div>
    </Modal>
  );
}

function PersonFacts({ person }: { person: TaskPerson }) {
  return <span className="block text-xs text-muted">{person.quality === null ? "No quality score yet" : `Quality ${person.quality}`} · {person.active_tasks} active {person.active_tasks === 1 ? "task" : "tasks"}</span>;
}

export function TaskActionsDialog({ task, needsProofreader, onClose, onUpdated, onStageChanged, onAssignProofreader }: {
  task: AdminTask;
  needsProofreader: boolean;
  onClose: () => void;
  onUpdated: (task: AdminTask) => void;
  onStageChanged: () => void;
  onAssignProofreader: () => void;
}) {
  const people = useResource(() => adminApi.taskPeople(task.id));
  const [assigning, setAssigning] = useState(false);
  const [workerId, setWorkerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const started = task.status === "in_progress";
  const movable = started || task.status === "offered" || task.status === "waiting_approval";
  const isOpen = movable && !task.worker_id && task.published;
  const name = task.worker_name || task.worker_email;
  const claims = people.data?.claims ?? [];

  async function run(action: () => Promise<AdminTask>, message: string) {
    setBusy(true); setError(null); setDone(null);
    try {
      onUpdated(await action());
      setDone(message); setAssigning(false); setWorkerId("");
      people.reload();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <Modal title="Task actions" subtitle={`${titleOf(task)} · ${task.order.reference}`} onClose={onClose} wide>
      <div className="flex flex-wrap items-center gap-3 text-sm"><TaskStatus task={task} />{name && <span className="text-muted">{name}</span>}{!task.published && <span className="text-muted">Hidden</span>}</div>
      <InlineError message={error} />
      <p role="status" className={done ? "flex items-center gap-2 rounded-btn bg-success-tint px-3 py-2.5 text-sm font-semibold text-success-ink" : "sr-only"}>{done && <><Check className="size-4 shrink-0" aria-hidden />{done}</>}</p>

      {movable && !task.worker_id && (
        <section>
          <Heading>Claims</Heading>
          {people.loading && !people.data ? <LoadingRows rows={2} /> : people.error ? <ErrorState error={people.error} onRetry={people.reload} /> : claims.length === 0 ? (
            <p className="text-xs text-muted">No claims</p>
          ) : <>
            <ul className="divide-y divide-line-neutral rounded-btn border border-line">
              {claims.map((person) => (
                <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0 text-sm"><strong>{person.name}</strong><PersonFacts person={person} />{person.claimed_at && <span className="block text-xs text-muted">Claimed {new Date(person.claimed_at).toLocaleString()}</span>}</span>
                  <span className="flex gap-2">
                    <Button className="px-4 py-2" disabled={busy} aria-label={`Accept ${person.name}`} onClick={() => run(() => adminApi.approveTaskClaim(task.id, person.id), "Claim accepted")}>Accept</Button>
                    <Button className="px-4 py-2" variant="secondary" disabled={busy} aria-label={`Reject ${person.name}`} onClick={() => run(() => adminApi.rejectTaskClaim(task.id, person.id), "Claim rejected")}>Reject</Button>
                  </span>
                </li>
              ))}
            </ul>
          </>}
        </section>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-2">
      {movable && (
        <section className="rounded-btn border border-line p-4">
          <Heading>Assignment</Heading>
          {started && <p className="mb-3 flex items-start gap-2 text-xs text-warning-ink"><AlertTriangle className="size-3.5 shrink-0" aria-hidden />Reassigning removes the current worker&apos;s access and task pay.</p>}
          <div className="flex flex-wrap gap-2">
            <Choice icon={<UserPlus className="size-4" />} title="Assign worker" pressed={assigning} disabled={busy} onClick={() => setAssigning(!assigning)} />
            <Choice icon={<Globe className="size-4" />} title={isOpen ? "Open for claims" : "Open to workers"} disabled={busy || isOpen}
              onClick={() => run(() => adminApi.openTask(task.id), "Open for claims")} />
          </div>
          {assigning && (
            <fieldset className="mt-4" disabled={busy}>
              <legend className="sr-only">Choose a worker</legend>
              {people.loading && !people.data ? <LoadingRows rows={3} /> : (
                <ul className="max-h-64 divide-y divide-line-neutral overflow-y-auto rounded-btn border border-line">
                  {people.data?.workers.map((person) => {
                    const current = person.id === task.worker_id;
                    const blocked = current || person.blockers.length > 0;
                    return (
                      <li key={person.id}><label className={`flex items-start gap-3 px-3 py-2 text-sm ${blocked ? "" : "cursor-pointer hover:bg-cream/50"}`}>
                        <input type="radio" name="worker" value={person.id} disabled={blocked} checked={workerId === person.id} onChange={() => setWorkerId(person.id)} className="mt-1" />
                        <span className="min-w-0"><strong className={blocked ? "text-muted" : ""}>{person.name}</strong>
                          {current ? <span className="block text-xs text-muted">Assigned</span> : person.blockers.length ? <span className="block text-xs text-warning-ink">Unavailable</span> : <PersonFacts person={person} />}</span>
                      </label>
                        {!current && !!person.blockers.length && <details className="px-3 pb-2 text-xs text-muted">
                          <summary className="w-fit cursor-pointer">Requirements</summary>
                          <ul className="mt-1 list-disc space-y-1 pl-4">{person.blockers.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                        </details>}
                      </li>
                    );
                  })}
                  {people.data?.workers.length === 0 && <li className="px-3 py-2 text-xs text-muted">No active workers</li>}
                </ul>
              )}
              <div className="mt-3 flex justify-end"><Button disabled={busy || !workerId} onClick={() => {
                const picked = people.data?.workers.find((w) => w.id === workerId);
                void run(() => adminApi.assignTask(task.id, workerId), `Assigned to ${picked?.name}`);
              }} className="px-3 py-2">{busy ? "Assigning…" : "Assign"}</Button></div>
            </fieldset>
          )}
        </section>
      )}

      <div className="space-y-4">
      {task.deliveries?.[0] && <section className="rounded-btn border border-line p-4"><Heading>Transcript</Heading><PushToClient orderId={task.order.id} reference={task.order.reference} title={titleOf(task)} latest={task.deliveries[0]} payment={task.payment_status} onChanged={onStageChanged} compact /></section>}

      {task.stage && <section className="rounded-btn border border-line p-4"><Heading>Order stage</Heading><OrderStageControl orderId={task.order.id} stage={task.stage} payment={task.payment_status} onChanged={onStageChanged} compact /></section>}
      </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-neutral pt-3">
        {needsProofreader && <Button onClick={onAssignProofreader}>Add proofreader</Button>}
        {task.role === "proofreader" && task.status === "submitted_qa" && <Link href={`/admin/tasks/${task.id}`} className="inline-flex rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent hover:bg-amber-hover">Review transcript</Link>}
        <Link href={`/admin/orders/${task.order.id}`} className={linkClass}>Order details</Link>
      </div>
    </Modal>
  );
}

function Choice({ icon, title, pressed, disabled, onClick }: { icon: ReactNode; title: string; pressed?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-expanded={pressed} disabled={disabled} onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-btn border px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${pressed ? "border-amber bg-amber/10" : "border-line enabled:hover:border-amber"}`}>
      <span aria-hidden>{icon}</span>
      <span>{title}</span>
    </button>
  );
}
