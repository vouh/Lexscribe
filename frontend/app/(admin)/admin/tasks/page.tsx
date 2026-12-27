"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ClipboardList, Eye, Plus, Send, Search, Trash2, X } from "lucide-react";
import { Button, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi, type AdminTask } from "@/lib/api/admin";
import type { AssignmentRole, OrderSummary } from "@/lib/api/worker-types";
import { caseTypeLabel, statusMeta, transcriptTypeLabel, taskType } from "@/lib/worker-labels";
import { formatCurrency } from "@/lib/utils";
import { useResource } from "@/lib/api/use-resource";
import { stageInfo } from "@/lib/order-labels";
import { TaskActionsDialog, TaskDetailsDialog, TaskStatus } from "./_components/task-dialogs";
import { NewTaskForm } from "./new-task-form";

function defaultDueAt() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

type GlossaryRow = { id: string; term: string; expansion: string | null; category: string | null };

const fieldClass = "mt-1.5 block w-full rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy";
const REDACTION_CATEGORIES = ["SSN", "DL", "PASSPORT", "TAXID", "FINANCIAL", "DOB", "ADDRESS", "MINOR", "OTHER"];
const suggestedRedactions = (caseType?: string) => REDACTION_CATEGORIES.filter((c) =>
  c !== "MINOR" || ["juvenile", "parental_rights", "termination"].includes(caseType ?? ""));

export default function AdminTasksPage() {
  const load = async () => {
    const [orders, tasks, users] = await Promise.all([adminApi.taskOrders(), adminApi.tasks(), adminApi.users()]);
    return { orders, tasks, users };
  };
  const { data, error, loading, reload, setData } = useResource(load);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [openTask, setOpenTask] = useState<{ id: string; view: "details" | "actions" } | null>(null);
  const [addMode, setAddMode] = useState<"new" | "existing">("new");
  const [newFormMounted, setNewFormMounted] = useState(false);
  const [newFormKey, setNewFormKey] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !addOpen) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [addOpen]);

  const [orderId, setOrderId] = useState("");
  const [role, setRole] = useState<AssignmentRole>("transcriber");
  const [workerId, setWorkerId] = useState("");
  const [dueAt, setDueAt] = useState(defaultDueAt);
  const [pay, setPay] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [details, setDetails] = useState<Partial<OrderSummary>>({});
  const [identityText, setIdentityText] = useState("");
  const [identityReady, setIdentityReady] = useState(false);
  const [identitySaved, setIdentitySaved] = useState(false);
  const [glossary, setGlossary] = useState<GlossaryRow[]>([]);
  const [term, setTerm] = useState("");
  const [expansion, setExpansion] = useState("");
  const [category, setCategory] = useState("name");

  const orders = data?.orders ?? [];
  const tasks = data?.tasks ?? [];
  const activeTask = tasks.find((task) => task.id === openTask?.id);
  const workers = (data?.users ?? []).filter(
    (user) => ["transcriber", "proofreader", "certifier"].includes(user.role) && user.status === "active",
  );
  const proofreadingTaskOrderIds = new Set(
    tasks.filter((task) => task.role === "proofreader" && task.status !== "declined").map((task) => task.order.id),
  );
  const proofreadQueue = tasks.filter(
    (task) => task.role === "transcriber" && task.status === "submitted_qa" &&
      (!proofreadingTaskOrderIds.has(task.order.id) || tasks.some((p) =>
        p.order.id === task.order.id && p.role === "proofreader" && p.status === "offered" && !p.worker_id)),
  );
  const filteredTasks = tasks.filter((task) => {
    if (statusFilter !== "all" && task.status !== statusFilter) return false;
    if (roleFilter !== "all" && task.role !== roleFilter) return false;
    const query = search.trim().toLowerCase();
    return !query || [task.order.reference, task.order.matter_name, task.worker_name, task.worker_email]
      .concat(task.client_name ?? null)
      .some((value) => value?.toLowerCase().includes(query));
  });

  function openAddTask(task?: AdminTask) {
    setAddMode(task ? "existing" : "new");
    if (!task) setNewFormMounted(true);
    setOrderId(task?.order.id ?? "");
    setRole(task ? "proofreader" : "transcriber");
    setWorkerId("");
    setPay("");
    setDueAt(defaultDueAt());
    setMessage(null);
    setAddOpen(true);
  }
  const selected = orders.find((o) => o.id === orderId) ?? proofreadQueue.find((task) => task.order.id === orderId)?.order ?? null;
  useEffect(() => {
    setIdentityReady(false);
    setIdentitySaved(false);
    setIdentityText("");
    if (!orderId || !selected || !(selected.protect_identities || ["juvenile", "parental_rights", "termination"].includes(selected.case_type))) return;
    let cancelled = false;
    adminApi.protectedIdentities(orderId).then(({ identities }) => {
      if (cancelled) return;
      setIdentityText(Object.entries(identities ?? {}).map(([name, initials]) => `${name} = ${initials}`).join("\n"));
      setIdentitySaved(identities !== null);
      setIdentityReady(true);
    }).catch((e) => { if (!cancelled) setMessage(e instanceof Error ? e.message : "Could not load protected identities."); });
    return () => { cancelled = true; };
  }, [orderId, selected?.case_type, selected?.protect_identities]);

  async function saveIdentities() {
    const identities: Record<string, string> = {};
    for (const line of identityText.split("\n").filter((s) => s.trim())) {
      const split = line.lastIndexOf("=");
      if (split < 1 || !line.slice(split + 1).trim()) {
        setMessage("Use one Full Name = Initials entry per line.");
        return;
      }
      identities[line.slice(0, split).trim()] = line.slice(split + 1).trim();
    }
    try {
      await adminApi.updateTaskOrder(orderId, { protected_identities: identities });
      setIdentitySaved(true);
      setMessage("Protected identities confirmed.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save identities."); }
  }
  const transcriberForSelected = tasks.find(
    (task) => task.order.id === orderId && task.role === "transcriber" && task.status === "submitted_qa",
  );
  const isProofreadSubmission = proofreadQueue.some((task) => task.order.id === orderId);
  const requiredSkill = role === "transcriber" ? "transcription" : role === "proofreader" ? "proofreading" : null;
  const assignableWorkers = workers.filter((user) => {
    if (requiredSkill && !user.skills.includes(requiredSkill)) return false;
    if (role === "proofreader" && user.id === transcriberForSelected?.worker_id) return false;
    return true;
  });

  useEffect(() => {
    if (!selected) {
      setDetails({});
      setGlossary([]);
      return;
    }
    setDetails({
      matter_name: selected.matter_name,
      transcript_type: selected.transcript_type,
      case_type: selected.case_type,
      delivery_tier: selected.delivery_tier,
      verbatim_mode: selected.verbatim_mode,
      timestamps_required: selected.timestamps_required,
      proceeding_type: selected.proceeding_type ?? null,
      timestamp_mode: selected.timestamp_mode ?? null,
      timestamp_interval_seconds: selected.timestamp_interval_seconds ?? 60,
      protect_identities: selected.protect_identities ?? false,
      template_options: selected.template_options ?? {},
      redaction_categories: selected.redaction_categories ?? null,
      redaction_policy_approved: selected.redaction_policy_approved ?? false,
      certification_required: false,
      redacted_copy_required: selected.redacted_copy_required,
      ai_authorized: selected.ai_authorized,
      external_ai_authorized: selected.external_ai_authorized ?? false,
      max_ai_runs: (selected as { max_ai_runs?: number }).max_ai_runs ?? 3,
    });
    let cancelled = false;
    adminApi
      .orderGlossary(selected.id)
      .then((rows) => {
        if (!cancelled) setGlossary(rows);
      })
      .catch(() => {
        if (!cancelled) setGlossary([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orderId) return;
    setBusy(true);
    setMessage(null);
    try {
      if (Object.keys(details).length > 0) {
        await adminApi.updateTaskOrder(orderId, details);
      }
      await adminApi.createTask({
        order_id: orderId,
        role,
        due_at: new Date(dueAt).toISOString(),
        worker_id: workerId || null,
        estimated_pay: Number(pay),
        pay_currency: currency.toUpperCase(),
      });
      setPay("");
      setWorkerId("");
      setOrderId("");
      reload();
      setAddOpen(false);
      setMessage(role === "proofreader" ? "Proofreading task published." : "Task published.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not publish the task.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails() {
    if (!orderId) return;
    setBusy(true);
    setMessage(null);
    try {
      const updated = await adminApi.updateTaskOrder(orderId, details);
      setData((prev) =>
        prev
          ? {
              ...prev,
              orders: prev.orders.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)),
            }
          : prev,
      );
      setMessage("Task details saved — workers will see these on Learn more.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not save details.");
    } finally {
      setBusy(false);
    }
  }

  async function addTerm(event: FormEvent) {
    event.preventDefault();
    if (!orderId || !term.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const row = await adminApi.addOrderGlossary(orderId, {
        term: term.trim(),
        expansion: expansion.trim() || null,
        category: category.trim() || null,
      });
      setGlossary((rows) => [...rows, row].sort((a, b) => a.term.localeCompare(b.term)));
      setTerm("");
      setExpansion("");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not add glossary term.");
    } finally {
      setBusy(false);
    }
  }

  async function removeTerm(termId: string) {
    if (!orderId) return;
    setBusy(true);
    try {
      await adminApi.deleteOrderGlossary(orderId, termId);
      setGlossary((rows) => rows.filter((r) => r.id !== termId));
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not delete term.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePublished(task: AdminTask) {
    setBusy(true);
    setMessage(null);
    try {
      const updated = await adminApi.setTaskPublished(task.id, !task.published);
      setData((prev) => prev && { ...prev, tasks: prev.tasks.map((t) => (t.id === updated.id ? updated : t)) });
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not change this task.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <InlineError message={addOpen ? null : message} />
      {loading && !data ? (
        <LoadingCard rows={5} />
      ) : error ? (
        <ErrorCard error={error} onRetry={reload} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input type="search" aria-label="Search tasks" placeholder="Search tasks or workers..."
                value={search} onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-btn border border-line bg-surface py-2.5 pl-9 pr-3 text-sm text-navy" />
            </label>
            <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy">
              <option value="all">All statuses</option>
              {Object.entries(statusMeta).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
            </select>
            <select aria-label="Filter by task type" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy">
              <option value="all">All task types</option>
              <option value="transcriber">Transcription</option>
              <option value="proofreader">Proofreading</option>
              <option value="certifier">Certification</option>
            </select>
            <Button onClick={() => openAddTask()}><Plus className="size-4" aria-hidden />Add task</Button>
          </div>
          <Card>
            <TaskList tasks={filteredTasks}
              empty={tasks.length ? "No tasks match your filters." : "No tasks yet. Add a task to get started."}
              busy={busy} onToggle={togglePublished}
              onView={(task) => setOpenTask({ id: task.id, view: "details" })} onActions={(task) => setOpenTask({ id: task.id, view: "actions" })} />
          </Card>
          {activeTask && openTask?.view === "details" && (
            <TaskDetailsDialog task={activeTask} onClose={() => setOpenTask(null)} onActions={() => setOpenTask({ id: activeTask.id, view: "actions" })} />
          )}
          {activeTask && openTask?.view === "actions" && (
            <TaskActionsDialog task={activeTask} onClose={() => setOpenTask(null)} onStageChanged={reload}
              needsProofreader={proofreadQueue.some((item) => item.id === activeTask.id)}
              onAssignProofreader={() => { setOpenTask(null); openAddTask(activeTask); }}
              onUpdated={(updated) => setData((prev) => prev && { ...prev, tasks: prev.tasks.map((t) => (t.id === updated.id ? updated : t)) })} />
          )}
          <dialog ref={dialogRef} aria-labelledby="add-task-title"
            onCancel={(e) => { if (busy) e.preventDefault(); else setAddOpen(false); }}
            className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
              <h2 id="add-task-title" className="font-display text-xl font-semibold">Add task</h2>
              <button type="button" aria-label="Close add task" disabled={busy} onClick={() => setAddOpen(false)}
                className="rounded-btn p-2 text-muted hover:bg-cream disabled:opacity-50"><X className="size-5" /></button>
            </div>
            <div className="space-y-4 p-4">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Task source">
                <Button type="button" variant={addMode === "new" ? "primary" : "secondary"} aria-pressed={addMode === "new"}
                  disabled={busy} onClick={() => { setAddMode("new"); setNewFormMounted(true); setMessage(null); }}>
                  Create new task
                </Button>
                <Button type="button" variant={addMode === "existing" ? "primary" : "secondary"} aria-pressed={addMode === "existing"}
                  disabled={busy} onClick={() => { setAddMode("existing"); setMessage(null); }}>
                  Use existing order
                </Button>
              </div>
              {newFormMounted && (
                <div hidden={addMode !== "new"}>
                  <NewTaskForm key={newFormKey} workers={workers} onBusyChange={setBusy}
                    onPublished={() => {
                      setNewFormKey((key) => key + 1);
                      setNewFormMounted(false);
                      setAddOpen(false);
                      setMessage(null);
                      reload();
                    }} />
                </div>
              )}
              <div hidden={addMode !== "existing"} className="space-y-4">
              <InlineError message={message} />
              <Card>
                {orders.length === 0 && proofreadQueue.length === 0 ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="No orders are ready to assign"
                    description="Add a client order first, then publish it as a task."
                  />
                ) : (
                  <form onSubmit={publish} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <label className="text-sm font-medium text-navy">
                      Order
                      <select required value={orderId} onChange={(e) => {
                        setOrderId(e.target.value);
                        setWorkerId("");
                        setRole(proofreadQueue.some((task) => task.order.id === e.target.value) ? "proofreader" : "transcriber");
                      }} className={fieldClass}>
                        <option value="">Choose an order</option>
                        {orders.map((order) => (
                          <option key={order.id} value={order.id}>
                            {order.reference} · {order.matter_name || caseTypeLabel[order.case_type]}
                          </option>
                        ))}
                        {proofreadQueue.map((task) => (
                          <option key={task.order.id} value={task.order.id}>
                            {task.order.reference} · {task.order.matter_name || caseTypeLabel[task.order.case_type]} · proofread
                          </option>
                        ))}
                      </select>
                    </label>
                    {selected && (
                      <div className="text-sm font-medium text-navy">
                        Client
                        <p className={fieldClass}>
                          {(selected as OrderSummary & { client_name?: string | null }).client_name
                            || tasks.find((t) => t.order.id === selected.id)?.client_name
                            || "Attached client"}
                        </p>
                        <p className="mt-1 text-xs font-normal text-muted">Hidden from workers</p>
                      </div>
                    )}
                    <label className="text-sm font-medium text-navy">
                      Task type
                      <select value={role} disabled={isProofreadSubmission} onChange={(e) => { setRole(e.target.value as AssignmentRole); setWorkerId(""); }} className={fieldClass}>
                        {!isProofreadSubmission && <option value="transcriber">Transcription</option>}
                        <option value="proofreader">Proofreading</option>
                      </select>
                    </label>
                    <label className="text-sm font-medium text-navy">
                      Assign to
                      <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className={fieldClass}>
                        <option value="">Open for eligible workers</option>
                        {assignableWorkers.map((worker) => (
                          <option key={worker.id} value={worker.id}>
                            {worker.full_name} · {worker.role}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm font-medium text-navy">
                      Due date and time
                      <input required type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={fieldClass} />
                    </label>
                    <label className="text-sm font-medium text-navy">
                      Estimated pay
                      <input required min="0" step="0.01" type="number" value={pay} onChange={(e) => setPay(e.target.value)} className={fieldClass} placeholder="e.g. 45.00" />
                    </label>
                    <label className="text-sm font-medium text-navy">
                      Currency
                      <input required minLength={3} maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value)} className={fieldClass} />
                    </label>
                    <div className="flex justify-end sm:col-span-2 xl:col-span-3">
                      <Button type="submit" disabled={busy || !orderId || !pay}>
                        {busy ? "Publishing…" : "Publish task"}
                      </Button>
                    </div>
                  </form>
                )}
              </Card>

              {orderId && (
                <>
                  <Card>
                    <CardTitle>Task details (worker Learn more)</CardTitle>
                    <p className="mb-4 text-sm text-muted">
                      These fields appear on the worker task details page for {selected?.reference}.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      <label className="text-sm font-medium text-navy sm:col-span-2 xl:col-span-3">
                        Matter name
                        <input
                          value={details.matter_name ?? ""}
                          onChange={(e) => setDetails((d) => ({ ...d, matter_name: e.target.value }))}
                          className={fieldClass}
                        />
                      </label>
                      {(details.protect_identities || ["juvenile", "parental_rights", "termination"].includes(details.case_type ?? "")) && <div className="space-y-2 text-sm text-navy">
                        <label>Protected identities · Full Name = Initials
                          <textarea value={identityText} disabled={!identityReady} onChange={(e) => {
                            setIdentityText(e.target.value); setIdentitySaved(false);
                          }} className={fieldClass} rows={3} />
                        </label>
                        <button type="button" disabled={!identityReady} onClick={() => void saveIdentities()}
                          className="font-semibold text-violet">{identitySaved ? "Confirmed" : "Confirm protected identities"}</button>
                        <p className="text-xs text-muted">Confirm the approved names and initials. Leave blank only when none apply.</p>
                      </div>}
                      <label className="text-sm font-medium text-navy">
                        Transcript format
                        <select
                          value={details.transcript_type ?? "texas_ufm"}
                          onChange={(e) => setDetails((d) => ({
                            ...d, transcript_type: e.target.value as OrderSummary["transcript_type"],
                            proceeding_type: e.target.value === "plain_verbatim" ? "non_court" : "hearing",
                            verbatim_mode: e.target.value === "plain_verbatim" ? d.verbatim_mode : "true",
                          }))}
                          className={fieldClass}
                        >
                          <option value="texas_ufm">Texas UFM</option>
                          <option value="federal">Federal</option>
                          <option value="plain_verbatim">Plain verbatim</option>
                        </select>
                      </label>
                      <label className="text-sm font-medium text-navy">
                        Proceeding
                        <select value={details.proceeding_type ?? (details.transcript_type === "plain_verbatim" ? "non_court" : "hearing")}
                          onChange={(e) => setDetails((d) => ({ ...d, proceeding_type: e.target.value }))}
                          className={fieldClass}>
                          {(details.transcript_type === "plain_verbatim"
                            ? ["non_court"] : ["hearing", "trial", "motion", "deposition", "euo", "sworn_statement"]
                          ).map((p) => <option key={p} value={p}>{p.replaceAll("_", " ")}</option>)}
                        </select>
                      </label>
                      <label className="text-sm font-medium text-navy">
                        Case type
                        <select
                          value={details.case_type ?? "civil"}
                          onChange={(e) => setDetails((d) => ({ ...d, case_type: e.target.value as OrderSummary["case_type"],
                            redaction_categories: null, redaction_policy_approved: false }))}
                          className={fieldClass}
                        >
                          <option value="civil">Civil</option>
                          <option value="criminal_appeal">Criminal appeal</option>
                          <option value="juvenile">Juvenile</option>
                          <option value="parental_rights">Parental rights</option>
                          <option value="termination">Termination</option>
                          <option value="non_court">Non-court</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-2 text-sm text-navy">
                        <input type="checkbox" checked={Boolean(details.protect_identities)}
                          onChange={(e) => setDetails((d) => ({ ...d, protect_identities: e.target.checked }))} />
                        Use protected initials for this order
                      </label>
                      <fieldset className="space-y-2 rounded-btn border border-line p-3 text-sm text-navy sm:col-span-2 xl:col-span-3">
                        <legend className="font-semibold">Approved document style</legend>
                        {(["include_index", "include_appearances", "b3_ruled"] as const).map((key) => (
                          <label key={key} className="mr-3 inline-flex items-center gap-1">
                            <input type="checkbox" checked={details.template_options?.[key] ?? key !== "b3_ruled"}
                              onChange={(e) => setDetails((d) => ({ ...d, template_options: { ...d.template_options, [key]: e.target.checked } }))} />
                            {{ include_index: "Index", include_appearances: "Appearances", b3_ruled: "B3 ruled box" }[key]}
                          </label>
                        ))}
                        <label className="block">Font
                          <select className={fieldClass} value={details.template_options?.font ?? "courier_new"}
                            onChange={(e) => setDetails((d) => ({ ...d, template_options: { ...d.template_options, font: e.target.value as "courier_new" | "times_new_roman" | "arial" } }))}>
                            <option value="courier_new">Courier New</option><option value="times_new_roman">Times New Roman</option><option value="arial">Arial</option>
                          </select>
                        </label>
                        <label className="block">Margins in inches
                          <input className={fieldClass} type="number" min=".5" max="1.5" step=".1"
                            value={details.template_options?.margin_inches ?? .8}
                            onChange={(e) => setDetails((d) => ({ ...d, template_options: { ...d.template_options, margin_inches: Number(e.target.value) } }))} />
                        </label>
                        <label className="block">Pages per volume (0 keeps one document)
                          <input className={fieldClass} type="number" min="0" max="2000" step="1"
                            value={details.template_options?.volume_pages ?? 0}
                            onChange={(e) => setDetails((d) => ({ ...d, template_options: { ...d.template_options, volume_pages: Math.trunc(Number(e.target.value)) } }))} />
                        </label>
                        {(["caption", "parties", "recording_date", "stipulations"] as const).map((key) => <label key={key} className="block">
                          {key.replaceAll("_", " ")}
                          <input className={fieldClass} value={details.template_options?.[key] ?? ""}
                            onChange={(e) => setDetails((d) => ({ ...d, template_options: { ...d.template_options, [key]: e.target.value } }))} />
                        </label>)}
                      </fieldset>
                      {details.redacted_copy_required && <fieldset className="space-y-2 rounded-btn border border-line p-3 text-sm text-navy sm:col-span-2 xl:col-span-3">
                        <legend className="font-semibold">Redaction policy</legend>
                        {REDACTION_CATEGORIES.map((category) => {
                          const categories = details.redaction_categories ?? suggestedRedactions(details.case_type);
                          return <label key={category} className="mr-3 inline-flex items-center gap-1">
                            <input type="checkbox" checked={categories.includes(category)} onChange={(e) => setDetails((d) => ({
                              ...d, redaction_policy_approved: false,
                              redaction_categories: e.target.checked ? [...categories, category] : categories.filter((c) => c !== category),
                            }))} />{category}
                          </label>;
                        })}
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={Boolean(details.redaction_policy_approved)}
                            onChange={(e) => setDetails((d) => ({ ...d, redaction_policy_approved: e.target.checked,
                              redaction_categories: d.redaction_categories ?? suggestedRedactions(d.case_type) }))} />
                          Client instructions reviewed and categories approved
                        </label>
                      </fieldset>}
                      <label className="text-sm font-medium text-navy">
                        Delivery speed
                        <select
                          value={details.delivery_tier ?? "standard"}
                          onChange={(e) => setDetails((d) => ({ ...d, delivery_tier: e.target.value as OrderSummary["delivery_tier"] }))}
                          className={fieldClass}
                        >
                          <option value="standard">Standard</option>
                          <option value="expedited">Expedited</option>
                          <option value="rush">Rush</option>
                          <option value="same_day">Same day</option>
                        </select>
                      </label>
                      <label className="text-sm font-medium text-navy">
                        Transcript style
                        <select
                          value={details.verbatim_mode ?? "true"}
                          onChange={(e) => setDetails((d) => ({ ...d, verbatim_mode: e.target.value as OrderSummary["verbatim_mode"] }))}
                          className={fieldClass}
                        >
                          <option value="true">True verbatim</option>
                          {details.transcript_type === "plain_verbatim" && <option value="clean">Clean verbatim</option>}
                        </select>
                      </label>
                      <label className="text-sm font-medium text-navy">Timestamps
                        <select value={details.timestamp_mode ?? (details.timestamps_required ? "speaker_change" : "off")}
                          onChange={(e) => setDetails((d) => ({ ...d, timestamp_mode: e.target.value as OrderSummary["timestamp_mode"], timestamps_required: e.target.value !== "off" }))}
                          className={fieldClass}>
                          <option value="off">Off</option><option value="periodic">Periodic</option>
                          <option value="speaker_change">Speaker change</option>
                        </select>
                      </label>
                      {details.timestamp_mode === "periodic" && <label className="text-sm font-medium text-navy">
                        Interval in seconds
                        <input type="number" min={1} max={3600} value={details.timestamp_interval_seconds ?? 60}
                          onChange={(e) => setDetails((d) => ({ ...d, timestamp_interval_seconds: Number(e.target.value) }))}
                          className={fieldClass} />
                      </label>}
                      {/* No longer offered. Older orders can only have it switched off. */}
                      {selected?.redacted_copy_required && <label className="flex items-center gap-2 text-sm font-medium text-navy">
                        <input
                          type="checkbox"
                          checked={Boolean(details.redacted_copy_required)}
                          onChange={(e) => setDetails((d) => ({ ...d, redacted_copy_required: e.target.checked }))}
                        />
                        Redacted copy required (switch off to release this order)
                      </label>}
                      <label className="flex items-center gap-2 text-sm font-medium text-navy">
                        <input
                          type="checkbox"
                          checked={Boolean(details.ai_authorized)}
                          onChange={(e) =>
                            setDetails((d) => ({
                              ...d,
                              ai_authorized: e.target.checked,
                              external_ai_authorized: e.target.checked ? d.external_ai_authorized : false,
                            }))
                          }
                        />
                        AI draft allowed (client permission on file)
                      </label>
                      <label className="flex items-center gap-2 text-sm font-medium text-navy">
                        <input
                          type="checkbox"
                          checked={Boolean(details.external_ai_authorized)}
                          disabled={!details.ai_authorized}
                          onChange={(e) => setDetails((d) => ({ ...d, external_ai_authorized: e.target.checked }))}
                        />
                        External AI allowed (AssemblyAI / OpenAI / Deepgram)
                      </label>
                      <label className="flex items-center gap-2 text-sm font-medium text-navy">
                        <span className="whitespace-nowrap">Max AI runs</span>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          className="w-20 rounded-btn border border-line bg-surface px-2 py-1 text-sm"
                          value={Number(details.max_ai_runs ?? 3)}
                          onChange={(e) =>
                            setDetails((d) => ({ ...d, max_ai_runs: Math.max(1, Math.min(50, Number(e.target.value) || 1)) }))
                          }
                        />
                      </label>
                    </div>
                    <div className="mt-4 flex justify-end">
                      <Button type="button" disabled={busy} onClick={() => void saveDetails()}>
                        Save task details
                      </Button>
                    </div>
                  </Card>

                  <Card>
                    <CardTitle>Matter glossary</CardTitle>
                    <p className="mb-4 text-sm text-muted">Names, places, and exhibits workers see on task details and in the editor.</p>
                    <form onSubmit={addTerm} className="mb-4 grid gap-3 sm:grid-cols-[1fr_1.4fr_140px_auto]">
                      <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Term" className={fieldClass} required />
                      <input value={expansion} onChange={(e) => setExpansion(e.target.value)} placeholder="Note / spelling" className={fieldClass} />
                      <select value={category} onChange={(e) => setCategory(e.target.value)} className={fieldClass}>
                        <option value="name">name</option>
                        <option value="place">place</option>
                        <option value="exhibit">exhibit</option>
                        <option value="legal">legal</option>
                      </select>
                      <Button type="submit" disabled={busy || !term.trim()}>
                        Add
                      </Button>
                    </form>
                    {glossary.length === 0 ? (
                      <p className="text-sm text-muted">No glossary terms yet.</p>
                    ) : (
                      <ul className="divide-y divide-line-neutral">
                        {glossary.map((row) => (
                          <li key={row.id} className="flex items-start justify-between gap-3 py-3">
                            <div>
                              <p className="font-semibold text-navy">
                                {row.term}{" "}
                                {row.category && <span className="text-xs font-normal uppercase text-muted">· {row.category}</span>}
                              </p>
                              {row.expansion && <p className="text-sm text-muted">{row.expansion}</p>}
                            </div>
                            <button
                              type="button"
                              aria-label={`Delete ${row.term}`}
                              disabled={busy}
                              onClick={() => void removeTerm(row.id)}
                              className="rounded-btn p-2 text-muted hover:bg-cream hover:text-error"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </>
              )}
              </div>
            </div>
          </dialog>
        </>
      )}
    </div>
  );
}

function TaskList({
  tasks,
  empty,
  busy,
  onToggle,
  onView,
  onActions,
}: {
  tasks: AdminTask[];
  empty: string;
  busy: boolean;
  onToggle: (task: AdminTask) => void;
  onView: (task: AdminTask) => void;
  onActions: (task: AdminTask) => void;
}) {
  if (!tasks.length) return <p className="py-6 text-sm text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line-neutral">
      {tasks.map((task) => (
        <div key={task.id} className="flex flex-wrap items-center gap-4 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1 basis-full sm:basis-0">
            <p className="font-semibold text-navy">
              {task.order.reference} · {task.order.matter_name || caseTypeLabel[task.order.case_type]}
            </p>
            <p className="mt-1 text-xs text-muted">
              {transcriptTypeLabel[task.order.transcript_type]} · {taskType(task.role)} · Due {new Date(task.due_at).toLocaleString()} ·{" "}
              {formatCurrency(task.estimated_pay, task.pay_currency)}
            </p>
            {task.client_name && (
              <p className="mt-1 text-xs text-muted">Client: {task.client_name}{task.stage && ` · Stage: ${stageInfo(task.stage).label}`}</p>
            )}
            <p className="mt-1 text-xs text-muted">
              {task.worker_name || task.worker_email ? `Assigned to ${task.worker_name || task.worker_email}` : "Open to eligible workers"}
            </p>
          </div>
          {["offered", "waiting_approval", "in_progress", "returned"].includes(task.status) && (
            <button type="button" role="switch" aria-checked={task.published} disabled={busy} onClick={() => onToggle(task)}
              aria-label={`Published to workers: ${task.order.reference} ${taskType(task.role)}`}
              title={task.published ? "Workers can see this task" : "Hidden from workers"}
              className="flex items-center gap-2 text-xs font-semibold text-navy disabled:opacity-50">
              <span aria-hidden className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${task.published ? "bg-success-ink" : "bg-muted"}`}>
                <span className={`size-4 rounded-full bg-white transition-transform ${task.published ? "translate-x-4" : ""}`} />
              </span>
              <span className="w-20 text-left">{task.published ? "Published" : "Unpublished"}</span>
            </button>
          )}
          <TaskStatus task={task} />
          <div className="flex items-center gap-2">
            <button type="button" aria-label={`View details: ${task.order.reference} ${taskType(task.role)}`} title="View details" onClick={() => onView(task)}
              className="rounded-btn border border-line p-2.5 text-navy hover:bg-cream"><Eye className="size-4" aria-hidden /></button>
            {task.deliveries?.[0] && !task.deliveries[0].pushed_at && <Button className="px-4 py-2.5" aria-label={`Push to client: ${task.order.reference}`} onClick={() => onActions(task)}><Send className="size-4" aria-hidden />Push to client</Button>}
            <Button className="px-4 py-2.5" variant={task.deliveries?.[0] && !task.deliveries[0].pushed_at ? "secondary" : "primary"} aria-label={`Actions: ${task.order.reference} ${taskType(task.role)}`} onClick={() => onActions(task)}>Actions</Button>
          </div>
        </div>
      ))}
    </div>
  );
}
