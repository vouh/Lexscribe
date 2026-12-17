"use client";

import { useCallback, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/primitives";
import { AssignmentsTable } from "@/features/worker/assignments-table";
import { acceptWorkerAssignment, getWorkerAssignments, type WorkerAssignment } from "@/lib/api/worker";
import { ApiError } from "@/lib/api/client";

export function WorkerQueue() {
  const [items, setItems] = useState<WorkerAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError("");
    try { const result = await getWorkerAssignments(); setItems(Array.isArray(result.items) ? result.items : []); }
    catch (cause) { setItems([]); setError(cause instanceof ApiError && cause.status === 404 ? "The assignment service is not connected yet." : "The assignment queue could not be loaded."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    getWorkerAssignments().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); })
      .catch((cause) => { if (active) { setItems([]); setError(cause instanceof ApiError && cause.status === 404 ? "The assignment service is not connected yet." : "The assignment queue could not be loaded."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function accept(assignment: WorkerAssignment) {
    setBusyId(assignment.assignment_id); setError(""); setNotice("");
    try { await acceptWorkerAssignment(assignment.assignment_id); setNotice(`Assignment ${assignment.order_id} accepted.`); await load(false); }
    catch (cause) { setError(cause instanceof ApiError && cause.status === 409 ? "This offer is no longer available. Refresh the queue." : "The assignment was not accepted."); }
    finally { setBusyId(""); }
  }

  return <Card><CardTitle action={<button type="button" onClick={() => void load()} className="text-xs font-semibold text-[#2563eb] hover:underline">Refresh</button>}>Assignments</CardTitle>{error && <p role="alert" className="mb-3 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm text-error">{error}</p>}{notice && <p role="status" className="mb-3 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm text-navy-soft">{notice}</p>}{loading ? <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading eligible assignments…</p> : <AssignmentsTable rows={items} busyId={busyId} onAccept={(assignment) => void accept(assignment)} />}</Card>;
}
