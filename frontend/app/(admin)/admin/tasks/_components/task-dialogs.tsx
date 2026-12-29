"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Send, UserPlus, X } from "lucide-react";
import { Badge, Button } from "@/components/ui/primitives";
import { ErrorState, InlineError, LoadingRows } from "@/components/ui/states";
import { adminApi, type AdminTask } from "@/lib/api/admin";
import { errorMessage } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { stageInfo } from "@/lib/order-labels";
import { caseTypeLabel, statusMeta, transcriptTypeLabel, taskType } from "@/lib/worker-labels";
import { formatCurrency } from "@/lib/utils";
import { operationsApi } from "@/lib/api/operations";

const words = (value: string) => value.replaceAll("_", " ");
const titleOf = (task: AdminTask) => task.order.matter_name || caseTypeLabel[task.order.case_type];

/** What an admin should read for a task's state; claims and final review matter more than the raw status. */
export function TaskStatus({ task }: { task: AdminTask }) {
  if (task.claim_count) return <Badge tone="warning">{task.claim_count === 1 ? "1 claim to review" : `${task.claim_count} claims to review`}</Badge>;
  if (task.role === "proofreader" && task.status === "submitted_qa") return <Badge tone="warning">Awaiting admin</Badge>;
  if (task.status === "offered") return <Badge tone="info">{task.worker_id ? "Assigned, not started" : "Open to claim"}</Badge>;
  return <Badge tone={statusMeta[task.status].tone}>{statusMeta[task.status].label}</Badge>;
}

export function Modal({ title, subtitle, onClose, children, compact = false, wide = false }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; compact?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="task-dialog-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={`fixed inset-0 m-auto max-h-[88dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45 ${wide ? "max-w-7xl" : compact ? "max-w-lg" : "max-w-2xl"}`}>
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
        <div className="min-w-0"><h2 id="task-dialog-title" className="font-display text-xl font-semibold">{title}</h2>{subtitle && <p className="mt-0.5 text-sm break-words text-muted">{subtitle}</p>}</div>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream"><X className="size-5" /></button>
      </div>
      <div className={compact ? "space-y-4 p-4" : "space-y-6 p-5"}>{children}</div>
    </dialog>
  );
}

const linkClass = "text-sm font-semibold text-violet hover:underline";

export function TaskDetailsDialog({ task, onClose, onActions }: { task: AdminTask; onClose: () => void; onActions: () => void }) {
  const { order } = task;
  const yesNo = (value?: boolean) => (value ? "Yes" : "No");
  const facts: [string, string][] = [
    ["Client", task.client_name || "Not recorded"],
    ["Stage", task.stage ? stageInfo(task.stage).label : "Not recorded"],
    ["Expert", task.worker_name || task.worker_email || "Nobody yet"],
    ["Task type", taskType(task.role)],
    ["Pay", formatCurrency(task.estimated_pay, task.pay_currency)],
    ["Due", new Date(task.due_at).toLocaleString()],
    ["Visible to experts", task.published ? "Yes, published" : "No, unpublished"],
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
    <Modal title={titleOf(task)} onClose={onClose}>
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

export function TaskActionsDialog({ task, onClose, onUpdated, onStageChanged }: {
  task: AdminTask;
  onClose: () => void;
  onUpdated: (task: AdminTask) => void;
  onStageChanged: () => void;
}) {
  const can = useCan();
  const canAssign = can("tasks.assign");
  const people = useResource(() => canAssign ? adminApi.taskPeople(task.id) : Promise.resolve(null));
  const [override,setOverride]=useState("");
  const [assigning, setAssigning] = useState(false);
  const [reviewReassignment, setReviewReassignment] = useState(false);
  const [workerId, setWorkerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const movable = ["in_progress", "offered", "waiting_approval"].includes(task.status);
  const workers = people.data?.workers.filter(person => !person.blockers.length || person.id === task.worker_id) ?? [];
  const available = workers.some(person => person.id !== task.worker_id);
  const latest = task.deliveries?.[0];
  const canPush = !!latest && !latest.pushed_at;

  async function assign() {
    if (!assigning) { setAssigning(true); return; }
    if (!workerId) return;
    if (task.status === "in_progress" && !reviewReassignment) { setReviewReassignment(true); return; }
    setBusy(true); setError(null); setDone(null);
    try {
      const person = workers.find(worker => worker.id === workerId);
      onUpdated(await adminApi.assignTask(task.id, workerId, override));
      setDone(`Assigned to ${person?.name ?? "expert"}`); setAssigning(false); setReviewReassignment(false); setWorkerId(""); people.reload();
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function push() {
    setBusy(true); setPushing(true); setError(null); setDone(null);
    try { await operationsApi.pushToClient(task.order.id); setDone("Sent to client"); onStageChanged(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); setPushing(false); }
  }

  return <Modal title="Task actions" onClose={onClose} compact>
    {assigning && <div id="task-worker-picker">
      {people.error ? <ErrorState error={people.error} onRetry={people.reload} /> : people.loading ? <LoadingRows rows={1} /> : <>
        <label className="block text-xs font-semibold text-navy">Expert
          <select value={workerId} disabled={busy || !available} onChange={event => { setWorkerId(event.target.value); setReviewReassignment(false); }}
            className="mt-2 w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm font-normal text-navy">
            <option value="">{available ? "Select an expert" : "No experts available"}</option>
            {workers.map(person => <option key={person.id} value={person.id} disabled={person.id === task.worker_id}>{person.name}{person.id === task.worker_id ? " · Assigned" : ["admin", "super_admin"].includes(person.role ?? "") ? " · Admin" : ""}</option>)}
          </select>
        </label>
      </>}
    </div>}
    {!!workers.find(w=>w.id===workerId)?.warnings?.length&&<label className="block text-xs text-warning-ink">{workers.find(w=>w.id===workerId)?.warnings?.join(" · ")}<input value={override} minLength={10} onChange={e=>setOverride(e.target.value)} placeholder="Assignment reason" className="mt-2 w-full rounded-xl border border-line bg-surface p-3 text-navy"/></label>}
    {reviewReassignment && <p role="alert" className="text-xs text-warning-ink">Reassigning removes the current expert&apos;s access and task pay. Their saved transcript is kept. Confirm to continue.</p>}
    <div className={task.company_owned || !canAssign || !can("orders.send") ? "grid gap-3" : "grid grid-cols-2 gap-3"}>
      {canAssign && <Button variant="secondary" disabled={busy || !movable || (assigning && (!workerId || people.loading))}
        aria-expanded={assigning} aria-controls="task-worker-picker" title={!movable ? "Submitted or closed work cannot be reassigned" : undefined} onClick={() => void assign()}>
        <UserPlus className="size-4" />{busy && !pushing ? "Assigning…" : reviewReassignment ? "Confirm assign" : "Assign"}
      </Button>}
      {!task.company_owned && can("orders.send") && <Button disabled={busy || !canPush} title={!latest ? "A finished transcript is required" : latest.pushed_at ? "Already sent to client" : undefined} onClick={() => void push()}>
        <Send className="size-4" />{pushing ? "Sending…" : "Push to client"}
      </Button>}
    </div>
    <InlineError message={error} />
    {done && <p role="status" className="flex items-center gap-2 text-xs text-success-ink"><Check className="size-4" />{done}</p>}
  </Modal>;
}
