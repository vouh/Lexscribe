"use client";

import {useState} from "react";
import {api} from "@/lib/api/client";
import {useResource} from "@/lib/api/use-resource";
import {errorMessage} from "@/lib/api/worker";
import {Card,Button} from "@/components/ui/primitives";
import {ErrorCard,LoadingCard} from "@/components/ui/states";
type Worker={id:string;name:string;role:string;verification_status:string;clearance_level:string;
  jurisdictions:string[];transcript_types:string[];nda_signed:boolean;onboarding_passed:boolean};
export default function WorkersPage(){
  const {data,error,loading,reload}=useResource(()=>api<Worker[]>("/admin/workers"));
  const [message,setMessage]=useState("");
  if(loading&&!data)return <LoadingCard rows={4}/>;
  if(error)return <ErrorCard error={error} onRetry={reload}/>;
  return <div className="space-y-4"><h1 className="font-display text-2xl text-navy">Worker qualifications</h1>
    {message&&<p role="status" className="text-sm text-navy">{message}</p>}
    {data?.map(worker=><Card key={worker.id}>
      <h2 className="font-semibold text-navy">{worker.name}</h2>
      <p className="my-2 text-sm text-muted">{worker.role} · NDA {worker.nda_signed?"signed":"required"} · Onboarding {worker.onboarding_passed?"passed":"required"}</p>
      <form className="flex flex-wrap items-center gap-3 text-sm text-navy" onSubmit={e=>{
        e.preventDefault();const form=new FormData(e.currentTarget);
        void api(`/admin/workers/${worker.id}/qualification`,{method:"PUT",body:JSON.stringify({
          verification_status:form.get("verification_status"),clearance_level:form.get("clearance_level"),
          jurisdictions:form.get("texas")?["Texas"]:[],transcript_types:form.getAll("transcript_types"),review_notes:form.get("notes")
        })}).then(()=>{reload();setMessage("Qualification review saved.");}).catch(e=>setMessage(errorMessage(e)));
      }}>
        <select name="verification_status" defaultValue={worker.verification_status} aria-label="Verification status" className="rounded-btn border border-line bg-surface p-2">
          <option value="pending">Pending</option><option value="verified">Verified</option><option value="rejected">Rejected</option>
        </select>
        <select name="clearance_level" defaultValue={worker.clearance_level} aria-label="Clearance" className="rounded-btn border border-line bg-surface p-2">
          <option value="standard">Standard</option><option value="confidential">Confidential</option><option value="restricted">Restricted</option>
        </select>
        <label><input name="texas" type="checkbox" defaultChecked={worker.jurisdictions.includes("Texas")}/> Texas</label>
        {["texas_ufm","federal","plain_verbatim"].map(t=><label key={t}><input name="transcript_types" type="checkbox" value={t} defaultChecked={worker.transcript_types.includes(t)}/> {t.replaceAll("_"," ")}</label>)}
        <input name="notes" minLength={5} required placeholder="Review evidence / notes" aria-label="Review evidence" className="rounded-btn border border-line bg-surface p-2"/>
        <Button>Save qualification</Button>
      </form>
    </Card>)}
  </div>;
}
