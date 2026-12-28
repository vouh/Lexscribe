"use client";

import { FormEvent, useState } from "react";
import { Card, CardTitle, Button, EmptyState } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { inputClass } from "@/components/ui/data-table";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { errorMessage } from "@/lib/api/worker";
import { formatCurrency } from "@/lib/utils";
import { Wallet } from "lucide-react";

export function WalletsView() {
  const canPay = useCan()("finance.pay");
  const { data, error, loading, reload } = useResource(() => adminApi.wallets());
  const [workerId, setWorkerId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [kind, setKind] = useState<"payout" | "adjustment">("payout");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function adjust(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const body = { worker_id: workerId, amount: Number(amount), note: note || undefined };
      await (kind === "payout" ? adminApi.walletPayout(body) : adminApi.walletAdjust(body));
      setMsg(kind === "payout" ? "Payout recorded." : "Adjustment saved.");
      setAmount("");
      setNote("");
      reload();
    } catch (error) {
      setErr(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function pushAll() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = (await adminApi.pushPayable()) as { credited: number; skipped: number };
      setMsg(`Pushed ${res.credited} credits (${res.skipped} already credited).`);
      reload();
    } catch {
      setErr("Push failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {canPay && <div className="mb-8 flex flex-wrap items-start justify-end gap-4">
        <Button onClick={() => void pushAll()} disabled={busy}>
          Push all payable
        </Button>
      </div>}

      <div className="grid gap-6 *:min-w-0 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardTitle>Balances</CardTitle>
          {loading && !data ? (
            <LoadingCard rows={4} />
          ) : error || !data ? (
            <ErrorCard error={error} onRetry={reload} />
          ) : data.length === 0 ? (
            <EmptyState icon={Wallet} title="No wallets" description="Wallets are created when workers open the page or when you push payroll." />
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-skeleton text-navy">
                  <tr>
                    {["Worker", "Tier", "Balance", "Currency"].map((h) => (
                      <th key={h} className="px-5 py-3 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.map((w) => (
                    <tr
                      key={w.worker_id}
                      className="cursor-pointer border-t border-line-neutral text-navy hover:bg-cream/40"
                      onClick={() => setWorkerId(w.worker_id)}
                    >
                      <td className="px-5 py-3">
                        <span className="font-semibold">{w.worker_name}</span>
                        <span className="block text-xs text-muted">{w.worker_email}</span>
                      </td>
                      <td className="px-5 py-3">{w.pay_tier}</td>
                      <td className="px-5 py-3 font-semibold">{formatCurrency(w.balance, w.currency)}</td>
                      <td className="px-5 py-3">{w.currency}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {canPay && <Card>
          <CardTitle>Record a payout or adjustment</CardTitle>
          <form onSubmit={adjust} className="space-y-3 text-sm">
            <label className="block">
              Worker
              <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className={inputClass} required>
                <option value="">Choose a worker</option>
                {data?.map((w) => (
                  <option key={w.worker_id} value={w.worker_id}>
                    {w.worker_name} · {formatCurrency(w.balance, w.currency)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              Type
              <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={inputClass}>
                <option value="payout">Payout already sent to the worker</option>
                <option value="adjustment">Balance adjustment</option>
              </select>
            </label>
            {kind === "payout" && (
              <p className="text-xs text-muted">This records the payment and lowers the balance. It does not move any money.</p>
            )}
            <label className="block">
              {kind === "payout" ? "Amount paid" : "Amount (+ credit / − debit)"}
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                type="number"
                step="0.01"
                min={kind === "payout" ? "0.01" : undefined}
                className="mt-1 w-full rounded-btn border border-line px-3 py-2"
                required
              />
            </label>
            <label className="block">
              {kind === "payout" ? "Payment reference" : "Note"}
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 w-full rounded-btn border border-line px-3 py-2"
              />
            </label>
            <InlineError message={err} />
            {msg && <p className="text-sm text-green">{msg}</p>}
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : kind === "payout" ? "Record payout" : "Apply adjustment"}
            </Button>
          </form>
        </Card>}
      </div>
    </>
  );
}
