"use client";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { Button,Card } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { InlineError } from "@/components/ui/states";
import { errorMessage } from "@/lib/api/worker";

export function CertificateSign({assignmentId}:{assignmentId:string}) {
  const {data}=useResource(()=>api<{id:string;kind:string;number:string;expires_on:string}[]>('/worker/certification/credentials'));
  const [error,fail]=useState<string|null>(null),[signed,setSigned]=useState(false),[busy,wait]=useState(false);
  return <Card>{signed?<p className="text-success-ink">Certificate signed</p>:<form className="flex flex-wrap items-end gap-3" onSubmit={async e=>{e.preventDefault();wait(true);fail(null);try{await api(`/worker/assignments/${assignmentId}/certify`,{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});setSigned(true);}catch(e){fail(errorMessage(e));}finally{wait(false);}}}><label className="text-xs">Credential<select required name="credential_id" className={inputClass}><option value="">Choose verified credential</option>{data?.map(c=><option key={c.id} value={c.id}>{c.kind.replaceAll('_',' ')} · {c.number} · {c.expires_on}</option>)}</select></label><label className="flex-1 text-xs">Signature<input required name="signature" placeholder="Your full name" minLength={3} className={inputClass}/></label><Button disabled={busy}>Sign certificate</Button></form>}<InlineError message={error}/></Card>;
}
