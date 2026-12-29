"use client";

import { FloatingSearch } from "@/components/ui/floating-search";
import { MonthlySettlement } from "@/components/finance/monthly-settlement";

import { useFinancePeriod } from "./finance-period";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Eye, Wallet } from "lucide-react";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { Badge, Button, Card, EmptyState, type BadgeTone } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi } from "@/lib/api/admin";
import { operationsApi, type PayAccount, type PayrollRow, type WorkerPay } from "@/lib/api/operations";
import { downloadFile } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { useCan } from "@/lib/auth/access";
import { dateOnly, dateTime, money } from "@/lib/order-labels";
import { cn } from "@/lib/utils";
import { taskType } from "@/lib/worker-labels";
import { WorkerPayments } from "./finance-overview";

const VIEWS = [["workers", "Experts"], ["jobs", "Job pay"], ["payments", "Payments sent"], ["settlement", "Monthly settlement"]] as const;
const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  pending: { label: "Not approved", tone: "neutral" },
  held: { label: "Approved, part held", tone: "info" },
  payable: { label: "Approved", tone: "info" },
  paid: { label: "All on balance", tone: "success" },
  disputed: { label: "Disputed", tone: "error" },
};
const LEDGER: Record<string, string> = { payroll_credit: "Job pay added", adjustment: "Correction", payout: "Payment sent" };
const filterClass = "rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy";
const cell = "tabular-nums whitespace-nowrap";

/** Everything about worker money: who is owed what, what each job pays, and what was sent. */
export function PayrollView() {
  const pathname = usePathname();
  const wanted = useSearchParams().get("view");
  const view = VIEWS.find(([key]) => key === wanted)?.[0] ?? "workers";
  const navigation = <nav aria-label="Payroll sections" className="flex shrink-0 gap-x-5 border-b border-line whitespace-nowrap">
      {VIEWS.map(([key, label]) => <Link key={key} href={`${pathname}?tab=payroll&view=${key}`} aria-current={key === view ? "page" : undefined}
        className={cn("-mb-px border-b-2 px-1 py-2 text-sm font-semibold", key === view ? "border-amber text-navy" : "border-transparent text-muted hover:text-navy")}>{label}</Link>)}
    </nav>;
  return view === "settlement" ? <MonthlySettlement navigation={navigation} /> : view === "workers" ? <WorkersPay navigation={navigation} /> : view === "jobs" ? <JobPay navigation={navigation} /> : <WorkerPayments navigation={navigation} />;
}

function WorkersPay({ navigation }: { navigation: ReactNode }) {
  const canPay = useCan()("finance.pay");
  const { query } = useFinancePeriod();
  const { data, error, loading, reload } = useResource(() => operationsApi.workerPay(query), [query]);
  const [search, setSearch] = useState("");
  const [owedOnly, setOwedOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [paying, setPaying] = useState<WorkerPay | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const needle = search.trim().toLowerCase();
  const rows = data.workers.filter((row) => (!owedOnly || Number(row.owed) !== 0) && (!needle || `${row.worker} ${row.username}`.toLowerCase().includes(needle)));
  const ready = data.totals.filter((total) => Number(total.ready) > 0);
  const toAdd = data.workers.filter((row) => Number(row.ready) > 0).map((row) => row.worker_id);
  const wrong = data.workers.filter((row) => !row.adds_up);

  async function addReadyPay() {
    setBusy(true); setFailure(null); setNotice(null);
    try {
      const { credited, errors } = await adminApi.pushPayable(toAdd);
      if (credited) setNotice(`Pay from ${credited} ${credited === 1 ? "job" : "jobs"} added to balances.`);
      if (errors.length) setFailure(`${errors.length} ${errors.length === 1 ? "job was" : "jobs were"} not added, because the pay and the expert's balance are in different currencies.`);
      reload();
    } catch (cause) { setFailure(errorMessage(cause)); } finally { setBusy(false); }
  }
  function pay(row: WorkerPay) { setOpen(null); setNotice(null); setFailure(null); setPaying(row); }

  const amounts = (row: PayAccount) => [row.in_progress, row.disputed, row.held, row.ready, row.balance].map((amount, i) =>
    <td key={i} className={cn(cell, !Number(amount) && "text-muted")}>{money(amount, row.currency)}</td>);
  return <div className="space-y-4">
    <div className="flex flex-nowrap items-center gap-3 overflow-x-auto pb-1">
      <div className="mr-auto">{navigation}</div>
      <FloatingSearch value={search} onChange={setSearch} label="Search experts" placeholder="Expert or order" />
      <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm text-navy"><input type="checkbox" checked={owedOnly} onChange={(e) => setOwedOnly(e.target.checked)} />Only with money owed</label>
      {canPay && <Button className="shrink-0 whitespace-nowrap" disabled={busy || !ready.length} title={ready.length ? undefined : "No approved pay is waiting"} onClick={() => void addReadyPay()}>
        Add ready pay to balances{ready.length ? ` (${ready.map((total) => money(total.ready, total.currency)).join(" + ")})` : ""}</Button>}
    </div>
    <InlineError message={failure} />
    {!!wrong.length && <InlineError message={`These balances don't match their records and need checking before you pay: ${wrong.map((row) => row.worker).join(", ")}.`} />}
    {notice && <p role="status" className="rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink">{notice}</p>}
    <Card>
      {!rows.length ? <EmptyState icon={Wallet} title={data.workers.length ? "No experts match" : "No experts yet"} description="" /> :
        <DataTable headers={["Expert", "In progress", "Disputed", "On hold", "Ready", "Balance", "Owed", "Paid so far", "Actions"]} minWidth={980}>
          {rows.map((row) => <tr key={`${row.worker_id}-${row.currency}`}>
            <td><span className="font-semibold">{row.worker}</span><span className="block whitespace-nowrap text-xs text-muted">@{row.username}{row.status !== "active" ? ` · ${row.status}` : ""}</span></td>
            {amounts(row)}
            <td className={`${cell} font-semibold`}>{money(row.owed, row.currency)}</td>
            <td className={cell}>{money(row.paid, row.currency)}</td>
            <td><div className="flex items-center gap-2">
              <button type="button" title="View details" aria-label={`View pay details for ${row.worker}`} onClick={() => setOpen(row.worker_id)} className="inline-flex rounded-btn border border-line p-2 text-navy hover:bg-cream"><Eye className="size-4" aria-hidden /></button>
              {canPay && row.balance_currency && <Button variant="secondary" className="px-3 py-2" title="Record a payment or correction" disabled={busy} aria-label={`Record payment for ${row.worker}`} onClick={() => pay(row)}>Record</Button>}
            </div></td>
          </tr>)}
          {!needle && !owedOnly && data.totals.map((total) => <tr key={total.currency} className="bg-skeleton font-semibold">
            <td>Total {total.currency}</td>{amounts(total)}<td className={cell}>{money(total.owed, total.currency)}</td><td className={cell}>{money(total.paid, total.currency)}</td><td />
          </tr>)}
        </DataTable>}
    </Card>
    <p className="text-xs text-muted">Owed = on hold + ready + balance. Work in progress and disputed pay are not owed yet.</p>
    {open && <StatementDialog workerId={open} onClose={() => setOpen(null)} />}
    {paying && <PaymentDialog row={paying} onClose={() => setPaying(null)} onSaved={(message) => { setPaying(null); setNotice(message); reload(); }} />}
  </div>;
}

function StatementDialog({ workerId, onClose }: { workerId: string; onClose: () => void }) {
  const { data, error, loading, reload } = useResource(() => operationsApi.payStatement(workerId), [workerId]);
  const history = !!data && (data.jobs.length > 0 || data.ledger.length > 0);
  return <DashboardModal wide={history} title={data ? `Pay details: ${data.worker}` : "Pay details"} onClose={onClose}>
    {loading && !data ? <LoadingCard rows={5} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : <div className="space-y-6">
      {!data.accounts.length && <p className="text-sm text-muted">No pay recorded yet.</p>}
      {data.accounts.map((account) => <section key={account.currency} className="space-y-3">
        <div className="grid gap-4 md:grid-cols-2">
          <Sum title={`How it adds up (${account.currency})`} currency={account.currency} total={["Owed", account.owed]}
            rows={[["Approved job pay", account.earned], ["Corrections", account.corrections], ["Payments sent", Number(account.paid) ? -Number(account.paid) : 0]]} />
          <Sum title="Where it is now" currency={account.currency} total={["Owed", account.owed]}
            rows={[["On balance, can be paid", account.balance], ["Ready to add to balance", account.ready], ["On hold", account.held]]} />
        </div>
        <p className="flex flex-wrap gap-x-6 gap-y-1 rounded-btn bg-skeleton px-4 py-3 text-sm">
          <span className="font-semibold">Not owed yet</span>
          <span>Work in progress <strong className="tabular-nums">{money(account.in_progress, account.currency)}</strong></span>
          <span>Disputed <strong className="tabular-nums">{money(account.disputed, account.currency)}</strong></span>
        </p>
        {!account.adds_up && <InlineError message="These figures don't match the stored balance. Check them before paying." />}
      </section>)}
      {!!data.jobs.length && <section><h3 className="mb-2 font-semibold">Jobs</h3><JobsTable rows={data.jobs} worker={false} /></section>}
      {!!data.ledger.length && <section><h3 className="mb-2 font-semibold">Balance history</h3>
        <DataTable headers={["Date", "What happened", "Details", "Amount", "Balance after"]} minWidth={700}>
          {data.ledger.map((move) => <tr key={move.id}><td className="whitespace-nowrap">{dateTime(move.at)}</td><td>{LEDGER[move.kind] ?? move.kind}</td><td className="break-words">{move.note || "—"}</td>
            <td className={cell}>{money(move.amount, move.currency)}</td><td className={`${cell} font-semibold`}>{money(move.balance, move.currency)}</td></tr>)}
        </DataTable></section>}
      {!history && <p className="text-sm text-muted">Jobs and balance history appear here once an order is delivered.</p>}
    </div>}
  </DashboardModal>;
}

/** A short list of amounts with their total underneath. */
function Sum({ title, rows, total, currency }: { title: string; rows: [string, string | number][]; total: [string, string]; currency: string }) {
  return <div className="rounded-card border border-line">
    <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">{title}</h3>
    <dl className="px-4 text-sm">
      {rows.map(([label, amount]) => <div key={label} className="flex justify-between gap-4 py-2"><dt className="text-muted">{label}</dt><dd className="tabular-nums">{money(amount, currency)}</dd></div>)}
      <div className="flex items-baseline justify-between gap-4 border-t border-line py-3 font-semibold"><dt>{total[0]}</dt><dd className="text-lg tabular-nums">{money(total[1], currency)}</dd></div>
    </dl>
  </div>;
}

function JobsTable({ rows, worker = true }: { rows: PayrollRow[]; worker?: boolean }) {
  return <DataTable headers={[...(worker ? ["Expert"] : []), "Order", "Task type", "Agreed pay", "On balance", "Ready to add", "On hold", "Disputed", "Hold ends", "Status"]} minWidth={1020}>
    {rows.map((row) => <tr key={row.id}>
      {worker && <td className="font-semibold">{row.worker}</td>}
      <td><Link href={`/admin/orders/${row.order_id}`} className="font-semibold text-violet hover:underline">{row.matter_name || "View order"}</Link></td>
      <td>{taskType(row.role)}</td>
      <td className={`${cell} font-semibold`}>{money(row.amount, row.currency)}</td>
      {[row.on_balance, row.ready, row.retained, row.disputed].map((amount, i) => <td key={i} className={cn(cell, !Number(amount) && "text-muted")}>{money(amount, row.currency)}</td>)}
      <td className="whitespace-nowrap">{Number(row.retained) && row.release_at ? dateOnly(row.release_at) : "—"}</td>
      <td><Badge tone={STATUS[row.status]?.tone ?? "neutral"}>{STATUS[row.status]?.label ?? row.status}</Badge></td>
    </tr>)}
  </DataTable>;
}

function JobPay({ navigation }: { navigation: ReactNode }) {
  const { query } = useFinancePeriod();
  const { data, error, loading, reload } = useResource(() => operationsApi.payroll(query), [query]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const needle = search.trim().toLowerCase();
  const rows = data.filter((row) => (!status || row.status === status) && (!needle || `${row.worker} ${row.matter_name ?? ""} ${row.reference}`.toLowerCase().includes(needle)));
  async function exportCsv() {
    setBusy(true); setFailure(null);
    try { await downloadFile(`/admin/payroll.csv?${query}`, "lexscribe-payroll.csv"); } catch (cause) { setFailure(errorMessage(cause)); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <div className="flex flex-nowrap items-center gap-3 overflow-x-auto pb-1">
      <div className="mr-auto">{navigation}</div>
      <FloatingSearch value={search} onChange={setSearch} label="Search job pay" placeholder="Expert or order" />
      <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={filterClass}>
        <option value="">All statuses</option>{Object.entries(STATUS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <Button variant="secondary" disabled={busy} onClick={() => void exportCsv()}>Export CSV</Button>
    </div>
    <InlineError message={failure} />
    <Card>{rows.length ? <JobsTable rows={rows} /> : <EmptyState icon={Wallet} title={data.length ? "No jobs match" : "No job pay yet"} description={data.length ? "" : "A job appears here when its order is delivered."} />}</Card>
  </div>;
}

function PaymentDialog({ row: wallet, onClose, onSaved }: { row: WorkerPay; onClose: () => void; onSaved: (message: string) => void }) {
  const owed = Number(wallet.balance) > 0;
  const [kind, setKind] = useState<"payment" | "correction">(owed ? "payment" : "correction");
  const [amount, setAmount] = useState(owed ? wallet.balance : "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const payment = kind === "payment";

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setFailure(null);
    const body = { worker_id: wallet.worker_id, amount: Number(amount), note: note.trim() || undefined };
    try {
      await (payment ? adminApi.walletPayout(body) : adminApi.walletAdjust(body));
      onSaved(payment ? `Payment to ${wallet.worker} recorded.` : `${wallet.worker}'s balance corrected.`);
    } catch (e) { setFailure(errorMessage(e)); setBusy(false); }
  }

  return <DashboardModal title={`Record payment: ${wallet.worker}`} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-4 text-sm">
      <p>Balance: <strong>{money(wallet.balance, wallet.currency)}</strong></p>
      {!owed && <p className="text-muted">There is nothing on the balance to pay yet.{Number(wallet.ready) > 0 ? " Add their ready pay to balances first." : ""}</p>}
      <label className="block">What to record<select value={kind} className={inputClass} onChange={(e) => {
        const next = e.target.value as typeof kind;
        setKind(next); setAmount(next === "payment" && owed ? wallet.balance : "");
      }}>
        <option value="payment" disabled={!owed}>Payment already sent</option><option value="correction">Balance correction</option>
      </select></label>
      <label className="block">{payment ? "Amount paid" : "Change to the balance"} ({wallet.currency})
        <input type="number" step="0.01" required value={amount} min={payment ? "0.01" : undefined} max={payment ? wallet.balance : undefined} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
      </label>
      <label className="block">{payment ? "Payment reference (optional)" : "Reason (optional)"}<input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} /></label>
      <p className="text-xs text-muted">{payment ? "This lowers the balance. It does not send any money." : "Use a minus sign to take money off, for example -20."}</p>
      {!!Number(amount) && <p>Balance after: <strong>{money(Number(wallet.balance) + (payment ? -1 : 1) * Number(amount), wallet.currency)}</strong></p>}
      <InlineError message={failure} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !Number(amount)}>{busy ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  </DashboardModal>;
}
