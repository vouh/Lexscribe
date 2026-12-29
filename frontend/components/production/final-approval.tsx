"use client";

import { useState } from "react";
import { inputClass } from "@/components/ui/data-table";
import { Button, Card } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { adminApi } from "@/lib/api/admin";
import { errorMessage } from "@/lib/api/worker";
import { useCan } from "@/lib/auth/access";

/** The admin's last step: send it to the client, approve it only, or send it back with a reason. */
export function FinalApproval({ taskId, onDone }: { taskId: string; onDone: () => void }) {
  const can = useCan();
  const [returning, setReturning] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function finish(approve: boolean, options: { push?: boolean; note?: string } = {}) {
    setBusy(true); setFailure(null);
    try { await adminApi.finalizeProofreading(taskId, approve, options); onDone(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  if (!can("qa.approve")) return null;
  return (
    <Card className="space-y-4 text-sm text-navy">
      <InlineError message={failure} />
      {returning ? (
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void finish(false, { note: note.trim() }); }}>
          <label className="block">What needs to change?<textarea autoFocus required rows={3} maxLength={5000} value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} /></label>
          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setReturning(false)}>Cancel</Button>
            <Button disabled={busy || !note.trim()}>{busy ? "Sending…" : "Send back to the expert"}</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" disabled={busy} onClick={() => setReturning(true)}>Send back</Button>
          <Button variant="secondary" disabled={busy} title="Approve now and send it later" onClick={() => void finish(true)}>Approve only</Button>
          {can("orders.send") && <Button disabled={busy} onClick={() => void finish(true, { push: true })}>{busy ? "Saving…" : "Approve and send to client"}</Button>}
        </div>
      )}
    </Card>
  );
}
