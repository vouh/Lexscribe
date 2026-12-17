"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { LoaderCircle, Search } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import {
  type AdminOrder,
  type AdminWorkerOption,
  assignAdminOrder,
  getAdminAssignmentOptions,
  getAdminOrders,
  updateAdminOrderSla,
} from "@/lib/api/admin";
import { ApiError } from "@/lib/api/client";

const filters = ["All", "Needs assignment", "In progress", "In review"] as const;
type Filter = (typeof filters)[number];

export function AdminOrderBoard() {
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selected, setSelected] = useState<AdminOrder | null>(null);
  const [workers, setWorkers] = useState<AdminWorkerOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const result = await getAdminOrders();
      const items = Array.isArray(result.items) ? result.items : [];
      setOrders(items);
      setSelected((current) => current ? items.find((item) => item.order_id === current.order_id) ?? current : null);
    } catch (error) {
      setLoadError(adminError(error, "The operations API is unavailable. No sample queue is being shown."));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getAdminOrders().then((result) => { if (active) { const items = Array.isArray(result.items) ? result.items : []; setOrders(items); setSelected((current) => current ? items.find((item) => item.order_id === current.order_id) ?? current : null); } })
      .catch((error) => { if (active) { setLoadError(adminError(error, "The operations API is unavailable. No sample queue is being shown.")); setOrders([]); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    getAdminAssignmentOptions(selected.order_id)
      .then((result) => { if (active) setWorkers(Array.isArray(result.items) ? result.items : []); })
      .catch((error) => { if (active) setActionError(adminError(error, "Eligible workers could not be loaded.")); })
      .finally(() => { if (active) setOptionsLoading(false); });
    return () => { active = false; };
  }, [selected]);

  const visible = useMemo(() => orders.filter((order) => {
    const stage = (order.status_label || order.status).toLowerCase();
    const matchesFilter = filter === "All" || (filter === "Needs assignment" ? stage.includes("assignment") : filter === "In review" ? stage.includes("review") || stage.includes("approval") : !stage.includes("assignment") && !stage.includes("review") && !stage.includes("approval"));
    const needle = query.trim().toLowerCase();
    return matchesFilter && (!needle || `${order.order_id} ${order.matter_name} ${order.service_label} ${order.assigned_worker_name ?? "unassigned"}`.toLowerCase().includes(needle));
  }), [orders, filter, query]);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    setActionBusy(true); setActionError(""); setNotice("");
    try {
      await assignAdminOrder(selected.order_id, String(form.get("worker_id") ?? ""), String(form.get("assignment_reason") ?? "").trim());
      setNotice("Assignment saved. The queue now reflects the service response.");
      await loadOrders();
    } catch (error) { setActionError(adminError(error, "The assignment was not saved.")); }
    finally { setActionBusy(false); }
  }

  async function updateSla(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    const dueAt = String(form.get("due_at") ?? "");
    if (!dueAt) { setActionError("Choose a new due date and time."); return; }
    setActionBusy(true); setActionError(""); setNotice("");
    try {
      await updateAdminOrderSla(selected.order_id, new Date(dueAt).toISOString(), String(form.get("sla_reason") ?? "").trim());
      setNotice("SLA update saved.");
      await loadOrders();
    } catch (error) { setActionError(adminError(error, "The SLA update was not saved.")); }
    finally { setActionBusy(false); }
  }

  return <Card className="min-w-0"><CardTitle action={<button type="button" onClick={() => void loadOrders()} className="text-xs font-semibold text-[#2563eb] hover:underline">Refresh</button>}>Order operations</CardTitle>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filter admin orders">{filters.map((item) => <button type="button" key={item} aria-pressed={filter === item} onClick={() => setFilter(item)} className={`shrink-0 rounded-pill px-3 py-1.5 text-xs font-semibold ${filter === item ? "bg-navy text-white" : "border border-line bg-white text-muted"}`}>{item}</button>)}</div><label className="flex h-9 min-w-[190px] items-center gap-2 rounded-btn border border-line px-3 text-muted"><Search className="size-4" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search operations" placeholder="Search orders" className="w-full bg-transparent text-xs text-navy outline-none" /></label></div>
    {loadError && <p role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm text-warning-ink">{loadError}</p>}
      <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Matter</th><th className="px-3 py-3">Service</th><th className="px-3 py-3">Workflow</th><th className="px-3 py-3">Due</th><th className="px-3 py-3">Assigned to</th><th className="px-3 py-3" /></tr></thead><tbody>{visible.map((item) => <tr key={item.order_id} className="border-b border-line last:border-0"><td className="px-3 py-4"><span className="font-semibold text-navy">{item.matter_name}</span><span className="mt-1 block text-xs text-muted">{item.order_id}</span></td><td className="px-3 py-4 text-navy-soft">{item.service_label}</td><td className="px-3 py-4"><Badge tone={toneFor(item.status)}>{item.status_label}</Badge></td><td className="px-3 py-4 text-navy-soft">{item.due_at ? new Date(item.due_at).toLocaleString() : "Not set"}</td><td className="px-3 py-4 text-navy-soft">{item.assigned_worker_name || "Unassigned"}</td><td className="px-3 py-4"><button type="button" onClick={() => { setSelected(item); setWorkers([]); setOptionsLoading(true); setNotice(""); setActionError(""); }} className="text-xs font-bold text-[#2563eb] hover:underline">Manage</button></td></tr>)}</tbody></table>
      {loading && <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading live operations…</p>}
      {!loading && !loadError && visible.length === 0 && <p className="py-10 text-center text-sm text-muted">No live orders match those filters.</p>}
    </div>
    {selected && <section aria-label={`Manage ${selected.order_id}`} className="mt-6 rounded-xl border border-line bg-bg p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">Order actions</p><h3 className="mt-1 font-display text-xl font-bold text-navy">{selected.matter_name}</h3><p className="mt-1 text-xs text-muted">{selected.order_id} · {selected.service_label}</p></div><button type="button" onClick={() => setSelected(null)} className="text-sm font-semibold text-muted hover:text-navy">Close</button></div>
      {actionError && <p role="alert" className="mt-4 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm text-error">{actionError}</p>}{notice && <p role="status" className="mt-4 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm text-navy-soft">{notice}</p>}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <form onSubmit={assign} className="space-y-3"><h4 className="text-sm font-bold text-navy">Assign eligible worker</h4>{optionsLoading ? <p className="text-sm text-muted">Checking skill and CSR eligibility…</p> : <><select required name="worker_id" defaultValue="" className="h-11 w-full rounded-btn border border-line bg-white px-3 text-sm text-navy"><option value="" disabled>Select a verified eligible worker</option>{workers.filter((worker) => worker.eligible).map((worker) => <option key={worker.worker_id} value={worker.worker_id}>{worker.display_name}{worker.csr_verified ? " · CSR verified" : ""}</option>)}</select>{!workers.some((worker) => worker.eligible) && <p className="text-xs text-muted">No eligible worker is available. The service should explain qualification gaps.</p>}</>}
          <textarea required name="assignment_reason" minLength={5} maxLength={500} rows={2} placeholder="Reason for assignment or reassignment" className="w-full rounded-btn border border-line bg-white px-3 py-2 text-sm text-navy" /><button disabled={actionBusy || optionsLoading || !workers.some((worker) => worker.eligible)} className="rounded-btn bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{actionBusy ? "Saving…" : "Save assignment"}</button></form>
        <form onSubmit={updateSla} className="space-y-3"><h4 className="text-sm font-bold text-navy">Adjust SLA deadline</h4><input required name="due_at" type="datetime-local" defaultValue={selected.due_at ? toLocalInput(selected.due_at) : ""} className="h-11 w-full rounded-btn border border-line bg-white px-3 text-sm text-navy" /><textarea required name="sla_reason" minLength={5} maxLength={500} rows={2} placeholder="Reason for deadline change" className="w-full rounded-btn border border-line bg-white px-3 py-2 text-sm text-navy" /><button disabled={actionBusy} className="rounded-btn border border-line bg-white px-4 py-2.5 text-sm font-semibold text-navy disabled:opacity-50">Save SLA change</button></form>
      </div>
      <p className="mt-4 text-xs leading-5 text-muted">The server rechecks worker qualifications and records assignment/SLA changes in the audit log.</p>
    </section>}
  </Card>;
}

function toneFor(status: string): "success" | "warning" | "error" | "info" | "neutral" {
  const value = status.toLowerCase();
  if (value.includes("redact") || value.includes("blocked")) return "error";
  if (value.includes("assign") || value.includes("awaiting")) return "warning";
  if (value.includes("review") || value.includes("qa")) return "info";
  if (value.includes("deliver") || value.includes("complete")) return "success";
  return "neutral";
}

function toLocalInput(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function adminError(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status === 404) return "This operations API route is not implemented yet.";
  if (error instanceof ApiError && error.status === 403) return "Your account does not have permission for this operation.";
  if (error instanceof ApiError && error.status === 409) return "The order changed before this update. Refresh and review its current state.";
  if (error instanceof ApiError && error.status === 422) return "The service rejected these values. Review the form and try again.";
  return fallback;
}
