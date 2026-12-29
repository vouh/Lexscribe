"use client";
import { api } from "@/lib/api/client";
import { useState, type ReactNode, type FormEvent } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { settlementApi, type Settlement, type SettlementRate } from "@/lib/api/settlement";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";
import { downloadFile } from "@/lib/api/production";
import { applySiteMonth, calendarMonth, useSiteMonth } from "@/lib/site-month";
import { money, words } from "@/lib/order-labels";

export function MonthlySettlement({ navigation }: { navigation?: ReactNode }) {
  const { data, error, loading, reload } = useResource(settlementApi.list);
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return calendarMonth(d); });
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<string | null>(null), [reference, setReference] = useState("");
  const { historical } = useSiteMonth(); const can = useCan(); const row = data?.find(batch => batch.month === month);
  async function run(action: string) { setBusy(true); setFailure(null); try { if (action === "create") await settlementApi.create(month); else if (row) await settlementApi.action(row.id, action, reference); reload(); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); } }
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-4"><div className="flex flex-wrap items-center gap-3">{navigation}
    <input aria-label="Settlement month" type="month" min="2020-01" max={calendarMonth()} value={month} onChange={e => setMonth(e.target.value)} className={`${inputClass} mt-0! w-auto!`} />
    {row && <Badge tone={row.status === "paid" ? "success" : "warning"}>{words(row.status)}</Badge>}
    {historical ? <Button onClick={() => applySiteMonth(calendarMonth())}>Current month to manage settlement</Button> : !row && can("finance.edit") && <Button disabled={busy} onClick={() => void run("create")}>Create settlement</Button>}
    {row && ["approved", "paid"].includes(row.status) && <Button variant="secondary" onClick={() => void downloadFile(`/admin/settlements/${row.id}/csv`, `settlement-${month}.csv`).catch(e => setFailure(errorMessage(e)))}>Export CSV</Button>}
  </div><InlineError message={failure} />{row ? <>
    <Card>{row.lines.length ? <DataTable headers={["Expert", "Currency", "Ready", "Balance", "Held", "Disputed", "Fee", "Payout"]} minWidth={800}>{row.lines.map(line => <tr key={line.id}><td>{line.expert}</td><td>{line.currency} → {line.payout_currency}</td>{(["ready", "balance", "held", "disputed"] as const).map(key => <td key={key}>{money(line[key], line.currency)}</td>)}<td>{money(line.fee, line.payout_currency)}</td><td className="font-semibold">{line.payout_amount === null ? "Rate required" : money(line.payout_amount, line.payout_currency)}</td></tr>)}</DataTable> : <p className="text-muted">{row.status === "draft" ? "Close the month to snapshot eligible pay." : "No eligible pay in this month."}</p>}</Card>
    {!historical && row.status === "closed" && can("finance.edit") && <Rates key={row.id} row={row} onSaved={reload} />}
    {!historical && <div className="flex flex-wrap items-center justify-end gap-3">
      {["closed","approved"].includes(row.status)&&can("finance.approve")&&<form className="mr-auto flex items-end gap-2" onSubmit={e=>{e.preventDefault();setBusy(true);setFailure(null);void api(`/admin/settlements/${row.id}/reopen`,{method:'POST',body:JSON.stringify({reason:new FormData(e.currentTarget).get('reason')})}).then(reload).catch(e=>setFailure(errorMessage(e))).finally(()=>setBusy(false));}}><input required name="reason" minLength={10} placeholder="Reason to reclose" aria-label="Reopen reason" className={`${inputClass} w-56! mt-0!`}/><Button variant="secondary" disabled={busy}>Reopen</Button></form>}
      {row.status === "draft" && can("finance.edit") && <Button disabled={busy || month === calendarMonth()} onClick={() => void run("close")}>Close month</Button>}
      {row.status === "closed" && can("finance.approve") && <Button disabled={busy} onClick={() => void run("approve")}>Approve settlement</Button>}
      {row.status === "approved" && can("finance.pay") && <><input aria-label="Transfer reference" value={reference} onChange={e => setReference(e.target.value)} placeholder="Bank or mobile-money reference" className={`${inputClass} mt-0! w-80!`} /><Button disabled={busy || reference.trim().length < 3} onClick={() => void run("pay")}>Record batch paid</Button></>}
    </div>}{row.transfer_reference && <p className="text-xs text-muted">Transfer: {row.transfer_reference}</p>}
  </> : <Card><p className="text-muted">No settlement for this month.</p></Card>}</div>;
}

function Rates({ row, onSaved }: { row: Settlement; onSaved: () => void }) {
  const [rates, setRates] = useState<SettlementRate[]>(() => [...new Map(row.lines.filter(line => Number(line.original_amount) > 0).map(line => [`${line.currency}:${line.payout_currency}`, { currency: line.currency, payout_currency: line.payout_currency, rate: line.rate ?? "", fee: line.fee, source: line.rate_source ?? "" }])).values()]);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent) { e.preventDefault(); setBusy(true); setError(null); try { await settlementApi.rates(row.id, rates); onSaved(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }
  return <Card><form onSubmit={save} className="space-y-3"><h2 className="font-semibold">Exchange rates & fees</h2>{rates.map((rate, i) => <div key={rate.currency + rate.payout_currency} className="grid items-end gap-3 sm:grid-cols-4"><p className="py-2">{rate.currency} → {rate.payout_currency}</p>{(["rate", "fee", "source"] as const).map(key => <label key={key} className="text-xs capitalize">{key}<input required type={key === "source" ? "text" : "number"} step={key === "rate" ? "0.00000001" : "0.01"} min={key === "rate" ? "0.00000001" : "0"} value={rate[key]} onChange={e => setRates(values => values.map((value, n) => n === i ? { ...value, [key]: e.target.value } : value))} className={inputClass} /></label>)}</div>)}<InlineError message={error} /><div className="flex justify-end"><Button disabled={busy}>Save rates</Button></div></form></Card>;
}

export function ExpertSettlements() {
  const { data, loading, error, reload } = useResource(settlementApi.mine);
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <Card><details><summary className="cursor-pointer font-semibold">Monthly statements</summary><div className="mt-3">{data.length ? data.map(row => <div key={row.id} className="border-b border-line py-3"><div className="flex justify-between"><strong>{row.month}</strong><span>{words(row.status)}</span></div>{row.lines.map(line => <p key={line.id} className="mt-1 text-sm">{money(line.original_amount, line.currency)} → {money(line.payout_amount, line.payout_currency)} · Fee {money(line.fee, line.payout_currency)}</p>)}</div>) : <p className="text-muted">No approved statements yet.</p>}</div></details></Card>;
}
