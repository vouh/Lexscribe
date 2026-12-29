"use client";

import { useState, type FormEvent } from "react";
import { inputClass } from "@/components/ui/data-table";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";
import { workApi } from "@/lib/api/work";
import { errorMessage } from "@/lib/api/worker";

/** The browser's date-time field wants local time without a zone. */
function localTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Approve the order and hand it to a worker, together. */
export function StartWork({ orderId, unpaid, onStarted }: { orderId: string; unpaid: boolean; onStarted: () => void }) {
  const { data, error, loading, reload } = useResource(() => workApi.startOptions(orderId), [orderId]);
  const [due, setDue] = useState(() => localTime(new Date(Date.now() + 2 * 86_400_000)));
  const [workerId, setWorkerId] = useState("");
  const [override,setOverride]=useState("");
  const [pay, setPay] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setFailure(null);
    try { await workApi.start(orderId, { due_at: new Date(due).toISOString(), worker_id: workerId || null, estimated_pay: pay, pay_currency: currency.toUpperCase(), override_reason: override }); onStarted(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  return (
    <Card>
      <CardTitle>Start the work</CardTitle>
      <form onSubmit={start} className="space-y-4 text-sm text-navy">
        <p className="text-muted">{data.document_work ? "The expert corrects the client's file and uploads the finished one." : data.role === "proofreader" ? "The expert corrects the client's transcript against the recording." : "The expert transcribes the recording. A proofreading task opens when they submit."}</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[2fr_1.5fr_1fr_6rem]">
          <label>Expert<select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className={inputClass}>
            <option value="">Leave open for experts to claim</option>
            {data.workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
          </select>{data.not_eligible > 0 && <span className="mt-1 block text-xs text-muted">{data.not_eligible} not eligible for this order</span>}</label>
          <label>Due<input type="datetime-local" required value={due} onChange={(e) => setDue(e.target.value)} className={inputClass} /></label>
          <label>Expert pay<input type="number" required min="0" step="0.01" value={pay} onChange={(e) => setPay(e.target.value)} className={inputClass} /></label>
          <label>Currency<input required pattern="[A-Za-z]{3}" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value)} className={`${inputClass} uppercase`} /></label>
        </div>
        {!!data.workers.find(w=>w.id===workerId)?.warnings?.length&&<label className="block text-xs text-warning-ink">{data.workers.find(w=>w.id===workerId)?.warnings?.join(' · ')}<input required minLength={10} value={override} onChange={e=>setOverride(e.target.value)} placeholder="Assignment reason" className={inputClass}/></label>}
    <InlineError message={failure} />
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy || unpaid}>{busy ? "Starting…" : workerId ? "Approve and assign" : "Approve and publish"}</Button>
          {unpaid && <span className="text-muted">Waiting for the client&apos;s first payment.</span>}
        </div>
      </form>
    </Card>
  );
}
