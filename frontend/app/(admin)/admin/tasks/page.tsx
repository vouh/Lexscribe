"use client";

import { useState, type FormEvent } from "react";
import { ClipboardList } from "lucide-react";
import { Badge, Button, Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi, type AdminTask } from "@/lib/api/admin";
import type { AssignmentRole } from "@/lib/api/worker-types";
import { caseTypeLabel, statusMeta, transcriptTypeLabel } from "@/lib/worker-labels";
import { formatCurrency } from "@/lib/utils";
import { useResource } from "@/lib/api/use-resource";

function defaultDueAt() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export default function AdminTasksPage() {
  const load = async () => {
    const [orders, tasks, users] = await Promise.all([adminApi.taskOrders(), adminApi.tasks(), adminApi.users()]);
    return { orders, tasks, users };
  };
  const { data, error, loading, reload } = useResource(load);
  const [orderId, setOrderId] = useState("");
  const [role, setRole] = useState<AssignmentRole>("transcriber");
  const [workerId, setWorkerId] = useState("");
  const [dueAt, setDueAt] = useState(defaultDueAt);
  const [pay, setPay] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const orders = data?.orders ?? [];
  const tasks = data?.tasks ?? [];
  const workers = (data?.users ?? []).filter((user) =>
    ["transcriber", "proofreader", "certifier"].includes(user.role) && user.status === "active",
  );

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orderId) return;
    setBusy(true);
    setMessage(null);
    try {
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
      reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not publish the task.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewClaim(task: AdminTask, approve: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      if (approve) await adminApi.approveTaskClaim(task.id);
      else await adminApi.rejectTaskClaim(task.id);
      reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not update the claim.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Admin Dashboard"
        title="Tasks"
        description="Publish transcription work, assign it directly, or review workers’ open-task claims."
      />
      <div className="space-y-6">
        <InlineError message={message} />
        {loading && !data ? <LoadingCard rows={5} /> : error ? <ErrorCard error={error} onRetry={reload} /> : (
          <>
            <Card>
              <CardTitle>Publish a task</CardTitle>
              {orders.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="No orders are ready to assign"
                  description="Once client orders are in the system, choose one here to publish it as a task."
                />
              ) : (
                <form onSubmit={publish} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <label className="text-sm font-medium text-navy">
                    Order
                    <select required value={orderId} onChange={(event) => setOrderId(event.target.value)} className={fieldClass}>
                      <option value="">Choose an order</option>
                      {orders.map((order) => <option key={order.id} value={order.id}>{order.reference} · {order.matter_name || caseTypeLabel[order.case_type]}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-navy">
                    Task role
                    <select value={role} onChange={(event) => setRole(event.target.value as AssignmentRole)} className={fieldClass}>
                      <option value="transcriber">Transcriber</option>
                      <option value="proofreader">Proofreader</option>
                      <option value="certifier">Certifier</option>
                    </select>
                  </label>
                  <label className="text-sm font-medium text-navy">
                    Assign to
                    <select value={workerId} onChange={(event) => setWorkerId(event.target.value)} className={fieldClass}>
                      <option value="">Open for eligible workers</option>
                      {workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.full_name} · {worker.role}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-navy">
                    Due date and time
                    <input required type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className={fieldClass} />
                  </label>
                  <label className="text-sm font-medium text-navy">
                    Estimated pay
                    <input required min="0" step="0.01" type="number" value={pay} onChange={(event) => setPay(event.target.value)} className={fieldClass} placeholder="e.g. 45.00" />
                  </label>
                  <label className="text-sm font-medium text-navy">
                    Currency
                    <input required minLength={3} maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value)} className={fieldClass} />
                  </label>
                  <div className="sm:col-span-2 xl:col-span-3 flex justify-end">
                    <Button type="submit" disabled={busy || !orderId || !pay}>{busy ? "Publishing…" : "Publish task"}</Button>
                  </div>
                </form>
              )}
            </Card>

            <Card>
              <CardTitle>Claims waiting for approval</CardTitle>
              <TaskList tasks={tasks.filter((task) => task.status === "waiting_approval")} empty="No claims are waiting for review." busy={busy} onReview={reviewClaim} showWorker />
            </Card>

            <Card>
              <CardTitle>Published tasks</CardTitle>
              <TaskList tasks={tasks} empty="No tasks have been published yet." busy={busy} onReview={reviewClaim} showWorker={false} />
            </Card>
          </>
        )}
      </div>
    </>
  );
}

const fieldClass = "mt-1.5 block w-full rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy";
function TaskList({
  tasks,
  empty,
  busy,
  onReview,
  showWorker,
}: {
  tasks: AdminTask[];
  empty: string;
  busy: boolean;
  onReview: (task: AdminTask, approve: boolean) => void;
  showWorker: boolean;
}) {
  if (!tasks.length) return <p className="py-6 text-sm text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line-neutral">
      {tasks.map((task) => (
        <div key={task.id} className="flex flex-wrap items-center gap-4 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-navy">{task.order.reference} · {task.order.matter_name || caseTypeLabel[task.order.case_type]}</p>
            <p className="mt-1 text-xs text-muted">{transcriptTypeLabel[task.order.transcript_type]} · {task.role} · Due {new Date(task.due_at).toLocaleString()} · {formatCurrency(task.estimated_pay, task.pay_currency)}</p>
            {showWorker && <p className="mt-1 text-xs text-muted">Claimed by {task.worker_name || task.worker_email || "Unknown worker"}</p>}
          </div>
          <Badge tone={statusMeta[task.status].tone}>{statusMeta[task.status].label}</Badge>
          {task.status === "waiting_approval" && (
            <div className="flex gap-2">
              <Button disabled={busy} onClick={() => onReview(task, true)}>Approve</Button>
              <Button variant="secondary" disabled={busy} onClick={() => onReview(task, false)}>Reject</Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
