"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Send, Search, Trash2, X } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DeleteSelection, toggleSelected } from "@/components/ui/delete-selection";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi, type AdminTask } from "@/lib/api/admin";
import { caseTypeLabel, statusMeta, transcriptTypeLabel, taskType } from "@/lib/worker-labels";
import { formatCurrency } from "@/lib/utils";
import { useResource } from "@/lib/api/use-resource";
import { money, PAYMENT_LABEL, stageInfo, words } from "@/lib/order-labels";
import { errorMessage } from "@/lib/api/worker";
import { notifyClaimsChanged } from "@/lib/api/use-claim-count";
import { EditTaskDialog } from "./_components/edit-task-dialog";
import { TaskActionsDialog, TaskStatus } from "./_components/task-dialogs";
import { TaskTabs } from "./_components/task-tabs";
import { NewTaskForm } from "./new-task-form";

export default function AdminTasksPage() {
  const { data, error, loading, reload, setData } = useResource(async () => {
    const [tasks, users] = await Promise.all([adminApi.tasks(), adminApi.users()]);
    return { tasks, users };
  });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [formMounted, setFormMounted] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const confirm = useConfirm();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !addOpen) return;
    dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { dialog.close(); document.body.style.overflow = previous; };
  }, [addOpen]);
  const tasks = data?.tasks ?? [];
  const activeTask = tasks.find((task) => task.id === openTask);
  const editTask = tasks.find((task) => task.id === editing);
  const workers = (data?.users ?? []).filter((user) =>
    ["transcriber", "proofreader", "certifier", "admin", "super_admin"].includes(user.role) && user.status === "active");
  const filtered = tasks.filter((task) => {
    if (statusFilter !== "all" && task.status !== statusFilter) return false;
    if (roleFilter !== "all" && task.role !== roleFilter) return false;
    const query = search.trim().toLowerCase();
    return !query || [task.order.reference, task.order.matter_name, task.worker_name, task.worker_email, task.client_name]
      .some((value) => value?.toLowerCase().includes(query));
  });
  const update = (updated: AdminTask) => setData((prev) => prev && { ...prev, tasks: prev.tasks.map((task) => task.id === updated.id ? updated : task) });

  async function remove(ids: string[]) {
    const [first] = tasks.filter((task) => ids.includes(task.id));
    const one = ids.length === 1;
    const started = tasks.some((task) => ids.includes(task.id) && ["in_progress", "returned"].includes(task.status));
    if (!await confirm({
      title: one ? "Delete task?" : `Delete ${ids.length} tasks?`,
      message: `${one ? `${first?.order.matter_name || "This task"} will be deleted.` : "The selected tasks will be deleted."}${started ? " A worker has already started, and will lose access and the task's pay." : ""} The order, its files and any saved transcript are kept. This can't be undone.`,
      confirmLabel: "Delete", cancelLabel: "Cancel", tone: "danger",
    })) return;
    setDeleting(true); setFailure(null); setNotice(null);
    try {
      const { deleted } = await adminApi.deleteTasks(ids);
      setSelected((now) => now.filter((id) => !ids.includes(id)));
      setNotice(deleted === 1 ? "Task deleted." : `${deleted} tasks deleted.`);
      notifyClaimsChanged();
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setDeleting(false); reload(); }
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-3 xl:flex-nowrap">
      <TaskTabs claims={tasks.reduce((total, task) => total + task.claim_count, 0)} />
      <label className="relative min-w-48 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input type="search" aria-label="Search tasks" placeholder="Search tasks or workers..." value={search}
          onChange={(e) => setSearch(e.target.value)} className="w-full rounded-btn border border-line bg-surface py-2.5 pl-9 pr-3 text-sm text-navy" />
      </label>
      <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
        className="rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy">
        <option value="all">All statuses</option>
        {Object.entries(statusMeta).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
      </select>
      <select aria-label="Filter by task type" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
        className="rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy">
        <option value="all">All task types</option><option value="transcriber">Transcription</option>
        <option value="proofreader">Proofreading</option>
      </select>
      <Button onClick={() => { setFormMounted(true); setAddOpen(true); }}><Plus className="size-4" aria-hidden />Add task</Button>
    </div>
    <InlineError message={failure} />
    {notice && <p role="status" className="rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink">{notice}</p>}
    {loading && !data ? <LoadingCard rows={5} /> : error ? <ErrorCard error={error} onRetry={reload} /> :
      <Card>
        {filtered.length > 0 && <div className="mb-4 border-b border-line-neutral pb-4"><DeleteSelection ids={filtered.filter((task) => !task.delete_blocker).map((task) => task.id)} selected={selected} onChange={setSelected} onDelete={(ids) => void remove(ids)} busy={deleting} /></div>}
        <TaskList tasks={filtered} empty={tasks.length ? "No tasks match your filters." : "No tasks yet. Add a task to get started."}
        selected={selected} busy={deleting} onSelect={(id) => setSelected((now) => toggleSelected(now, id))}
        onEdit={(task) => setEditing(task.id)} onDelete={(task) => void remove([task.id])}
        onActions={(task) => setOpenTask(task.id)} /></Card>}
    {editTask && <EditTaskDialog key={editTask.id} task={editTask} onClose={() => setEditing(null)}
      onSaved={(saved) => { update(saved); setEditing(null); setFailure(null); setNotice("Changes saved."); reload(); }} />}
    {activeTask && <TaskActionsDialog task={activeTask} onClose={() => setOpenTask(null)} onStageChanged={reload}
      onUpdated={update} />}
    <dialog ref={dialogRef} aria-labelledby="add-task-title" onCancel={(e) => { if (busy) e.preventDefault(); else setAddOpen(false); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
        <h2 id="add-task-title" className="font-display text-xl font-semibold">Add task</h2>
        <button type="button" aria-label="Close add task" disabled={busy} onClick={() => setAddOpen(false)} className="rounded-btn p-2 text-muted hover:bg-cream disabled:opacity-50"><X className="size-5" /></button>
      </div>
      <div className="p-4">{formMounted && <NewTaskForm key={formKey} workers={workers} onBusyChange={setBusy} onPublished={() => {
        setFormKey((key) => key + 1); setFormMounted(false); setAddOpen(false); reload();
      }} />}</div>
    </dialog>
  </div>;
}

function TaskList({
  tasks,
  empty,
  selected,
  busy,
  onSelect,
  onEdit,
  onDelete,
  onActions,
}: {
  tasks: AdminTask[];
  empty: string;
  selected: string[];
  busy: boolean;
  onSelect: (id: string) => void;
  onEdit: (task: AdminTask) => void;
  onDelete: (task: AdminTask) => void;
  onActions: (task: AdminTask) => void;
}) {
  if (!tasks.length) return <p className="py-6 text-sm text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line-neutral">
      {tasks.map((task) => (
        <div key={task.id} className="flex flex-wrap items-center gap-4 py-4 first:pt-0 last:pb-0">
          <input type="checkbox" aria-label={`Select ${task.order.matter_name || "Task"} ${taskType(task.role)}`} checked={!task.delete_blocker && selected.includes(task.id)}
            disabled={busy || !!task.delete_blocker} title={task.delete_blocker ? `Can't be deleted: ${task.delete_blocker}` : undefined} onChange={() => onSelect(task.id)} />
          <div className="min-w-0 flex-1 basis-4/5 sm:basis-0">
            <p className="font-semibold text-navy">
              {task.order.matter_name || caseTypeLabel[task.order.case_type]}
            </p>
            <p className="mt-1 text-xs text-muted">
              {transcriptTypeLabel[task.order.transcript_type]} · {taskType(task.role)} · Due {new Date(task.due_at).toLocaleString()}
            </p>
            {task.client_name && (
              <p className="mt-1 text-xs text-muted">Client: {task.client_name}{task.stage && ` · Stage: ${stageInfo(task.stage).label}`}</p>
            )}
            <p className="mt-1 text-xs text-muted">
              {task.worker_name || task.worker_email ? `Assigned to ${task.worker_name || task.worker_email}` : "Open to eligible workers"}
            </p>
          </div>
          <dl className="grid shrink-0 grid-cols-3 gap-x-6 text-sm text-navy">
            <div><dt className="text-xs text-muted">Client pays</dt><dd className="font-semibold tabular-nums">{task.client_price ? money(task.client_price.amount, task.client_price.currency) : <span className="font-normal text-muted">{task.company_owned ? "Not billed" : "No invoice"}</span>}</dd>
              {task.client_price && task.payment_status && <dd className="mt-1"><Badge tone={task.payment_status === "paid" ? "success" : task.payment_status === "refunded" ? "error" : "warning"}>{PAYMENT_LABEL[task.payment_status] ?? words(task.payment_status)}</Badge></dd>}</div>
            <div><dt className="text-xs text-muted">Worker gets</dt><dd className="font-semibold tabular-nums">{formatCurrency(task.estimated_pay, task.pay_currency)}</dd></div>
            <div><dt className="text-xs text-muted">Margin</dt><dd className="font-semibold tabular-nums">{task.margin ? money(task.margin.amount, task.margin.currency) : <span className="font-normal text-muted">—</span>}</dd></div>
          </dl>
          <TaskStatus task={task} />
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/tasks/${task.id}/details`} aria-label={`Details: ${task.order.matter_name || "Task"} ${taskType(task.role)}`}
              className="inline-flex items-center justify-center rounded-btn border border-line px-4 py-2.5 text-sm font-semibold text-navy hover:bg-cream">Details</Link>
            {!task.company_owned && task.deliveries?.[0] && !task.deliveries[0].pushed_at && <Button className="px-4 py-2.5" aria-label={`Push to client: ${task.order.matter_name || "Task"}`} onClick={() => onActions(task)}><Send className="size-4" aria-hidden />Push to client</Button>}
            <Button className="px-4 py-2.5" variant={task.deliveries?.[0] && !task.deliveries[0].pushed_at ? "secondary" : "primary"} aria-label={`Actions: ${task.order.matter_name || "Task"} ${taskType(task.role)}`} onClick={() => onActions(task)}>Actions</Button>
            <Button className="px-3 py-2.5" variant="secondary" disabled={busy} aria-label={`Edit: ${task.order.matter_name || "Task"} ${taskType(task.role)}`} onClick={() => onEdit(task)}><Pencil className="size-4" aria-hidden />Edit</Button>
            <Button className="px-3 py-2.5" variant="secondary" disabled={busy || !!task.delete_blocker} title={task.delete_blocker ? `Can't be deleted: ${task.delete_blocker}` : "Delete"} aria-label={`Delete: ${task.order.matter_name || "Task"} ${taskType(task.role)}`} onClick={() => onDelete(task)}><Trash2 className="size-4" aria-hidden /></Button>
          </div>
        </div>
      ))}
    </div>
  );
}
