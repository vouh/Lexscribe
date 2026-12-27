"use client";

import {useState} from "react";
import {api} from "@/lib/api/client";
import {useResource} from "@/lib/api/use-resource";
import {errorMessage} from "@/lib/api/worker";
import {Card,Button} from "@/components/ui/primitives";
import {ErrorCard,LoadingCard} from "@/components/ui/states";
type Row={id:string;order_id:string;worker_id:string;role:string;currency:string;amount:string;retained:string;release_at:string|null;status:string};
export default function PayrollPage(){
  const {data,error,loading,reload}=useResource(()=>api<Row[]>("/admin/payroll"));
  const [message,setMessage]=useState("");
  if(loading&&!data)return <LoadingCard rows={4}/>;
  if(error)return <ErrorCard error={error} onRetry={reload}/>;
  return <Card><h1 className="font-display text-2xl text-navy">Payroll</h1>
    <p className="my-3 text-sm text-muted">Admin-set task pay is recorded on delivery. Disputed earnings remain blocked.</p>
    <Button variant="secondary" onClick={()=>void api("/admin/payroll/release-retention",{method:"POST"}).then(reload).catch(e=>setMessage(errorMessage(e)))}>
      Release expired retention
    </Button>
    {message&&<p role="alert" className="my-2 text-error">{message}</p>}
    <div className="overflow-auto"><table className="mt-4 w-full text-left text-sm text-navy">
      <thead><tr><th>Worker</th><th>Role</th><th>Amount</th><th>Retained</th><th>Status</th><th>Release</th></tr></thead>
      <tbody>{data?.map(r=><tr key={r.id} className="border-t border-line"><td className="py-2">{r.worker_id}</td><td>{r.role}</td>
        <td>{r.currency} {r.amount}</td><td>{r.retained}</td><td>{r.status}</td><td>{r.release_at?new Date(r.release_at).toLocaleDateString():"—"}</td></tr>)}</tbody>
    </table></div>
  </Card>;
}
