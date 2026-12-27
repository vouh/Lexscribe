"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api/client";
import type { Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

type Revision={id:string;order_id:string;reason:string;status:string};
export default function AdminOrdersPage() {
  const {data,error,loading,reload}=useResource(async()=>{
    const [orders,revisions]=await Promise.all([api<Order[]>("/admin/orders"),api<Revision[]>("/admin/revisions")]);
    return {orders,revisions};
  });
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function act(path:string,body?:unknown){
    setBusy(true);setMessage("");
    try{await api(path,{method:"POST",...(body?{body:JSON.stringify(body)}:{})});reload();}
    catch(e){setMessage(errorMessage(e));}finally{setBusy(false);}
  }
  if(loading&&!data)return <LoadingCard rows={4}/>;
  if(error)return <ErrorCard error={error} onRetry={reload}/>;
  return <div className="space-y-4"><h1 className="font-display text-2xl text-navy">Orders and intake review</h1>
    {message&&<p role="alert" className="text-error">{message}</p>}
    {data?.orders.map(order=><Card key={order.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="text-xs text-muted">{order.reference}</p><h2 className="text-lg font-semibold text-navy">{order.matter_name}</h2>
          <p className="text-sm text-muted">{order.status.replaceAll("_"," ")} · {order.quote?`${order.quote.currency} ${order.quote.amount} · ${order.quote.payment_status}`:"Needs a reviewed quote"}</p></div>
        <Link href="/admin/tasks" className="text-sm text-violet">Open task management</Link>
      </div>
      <details className="my-3 text-sm text-navy"><summary className="cursor-pointer">Intake and files</summary>
        <dl className="my-2 grid gap-2 md:grid-cols-2">{Object.entries(order.intake??{}).map(([key,value])=><div key={key}>
          <dt className="text-xs text-muted">{key.replaceAll("_"," ")}</dt><dd className="break-words">{typeof value==="object"?JSON.stringify(value):String(value)}</dd>
        </div>)}</dl>
        {order.media.map((m,i)=><p key={m.id}>File {i+1} · {m.kind} · {m.scan_status} · {m.duration_seconds??"?"}s</p>)}
      </details>
      {["juvenile","termination","parental_rights"].includes(String(order.intake?.case_type)) && <form className="my-3 space-y-2"
        onSubmit={e=>{
          e.preventDefault(); const form=new FormData(e.currentTarget);
          const identities:Record<string,string>={};
          for(const line of String(form.get("identities")??"").split("\n").filter(x=>x.trim())){
            const at=line.lastIndexOf("=");
            if(at<1||!line.slice(at+1).trim()){setMessage("Use Full Name = Initials on each line.");return;}
            identities[line.slice(0,at).trim()]=line.slice(at+1).trim();
          }
          setBusy(true);
          void api(`/admin/tasks/orders/${order.id}`,{method:"PATCH",body:JSON.stringify({protected_identities:identities})})
            .then(()=>setMessage("Protected identities confirmed.")).catch(e=>setMessage(errorMessage(e))).finally(()=>setBusy(false));
        }}>
        <label className="block text-sm text-navy">Approved protected names · Full Name = Initials
          <textarea name="identities" className="mt-1 w-full rounded-btn border border-line bg-surface p-2 text-sm" rows={2}/>
        </label>
        <Button disabled={busy} variant="secondary">Confirm protected identities</Button>
      </form>}
      {["order_received","intake_review"].includes(order.status)&&<div className="space-y-3">
        <form className="flex flex-wrap gap-2" onSubmit={e=>{
          e.preventDefault();const form=new FormData(e.currentTarget);
          void act(`/admin/orders/${order.id}/quote`,{amount:form.get("amount"),reason:form.get("reason"),payment_plan:form.get("payment_plan")});
        }}>
          <input aria-label="Agreed quote amount" name="amount" type="number" min=".01" step=".01" required placeholder="Agreed USD amount" className="rounded-btn border border-line bg-surface p-2 text-sm"/>
          <input aria-label="Reason for quote" name="reason" minLength={5} required placeholder="Quote / re-quote reason" className="rounded-btn border border-line bg-surface p-2 text-sm"/>
          <select name="payment_plan" aria-label="Payment terms" className="rounded-btn border border-line bg-surface p-2 text-sm">
            <option value="full">Full prepayment</option><option value="bespoke">50% deposit + authorized balance</option>
          </select>
          <Button variant="secondary" disabled={busy}>Issue reviewed quote</Button>
        </form>
        <Button disabled={busy} onClick={()=>void act(`/admin/orders/${order.id}/approve-intake`)}>Approve intake for assignment</Button>
        <p className="text-xs text-muted">Verified payment, complete scanned recordings and matching audio duration are required.</p>
      </div>}
    </Card>)}
    <h2 className="font-display text-xl text-navy">Revision review</h2>
    {data?.revisions.filter(r=>r.status==="requested").map(r=><Card key={r.id}>
      <p className="text-sm text-navy">{r.reason}</p>
      <form className="mt-2 flex flex-wrap gap-2" onSubmit={e=>{
        e.preventDefault();const form=new FormData(e.currentTarget);const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        void act(`/admin/revisions/${r.id}/decide`,{approve:action==="approve",notes:form.get("notes")});
      }}>
        <input name="notes" required minLength={5} placeholder="Decision notes" aria-label="Revision decision notes" className="rounded-btn border border-line bg-surface p-2 text-sm"/>
        <Button disabled={busy} value="approve">Approve revision</Button>
        <Button disabled={busy} variant="secondary" value="reject">Reject</Button>
      </form>
    </Card>)}
  </div>;
}
