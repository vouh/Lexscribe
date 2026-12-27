"use client";

import {useState} from "react";
import {api} from "@/lib/api/client";
import {useResource} from "@/lib/api/use-resource";
import {errorMessage} from "@/lib/api/worker";
import {Card,Button} from "@/components/ui/primitives";
import {ErrorCard,LoadingCard} from "@/components/ui/states";
type Agreement={id:string;title:string;body:string;version:string};
export default function AgreementPage(){
  const {data,error,loading,reload}=useResource(()=>api<Agreement|null>("/worker/confidentiality-agreement"));
  const [accepted,setAccepted]=useState(false);
  const [message,setMessage]=useState("");
  if(loading)return <LoadingCard rows={4}/>;
  if(error)return <ErrorCard error={error} onRetry={reload}/>;
  if(!data)return <Card>An administrator must publish the approved confidentiality agreement before you can sign it.</Card>;
  return <Card><h1 className="font-display text-2xl text-navy">{data.title}</h1>
    <div className="my-5 whitespace-pre-wrap text-sm text-navy">{data.body}</div>
    <label className="my-3 flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>I have read and accept this agreement.</label>
    <Button disabled={!accepted} onClick={()=>void api("/worker/confidentiality-agreement",{method:"POST",body:JSON.stringify({
      resource_id:data.id,version:data.version,accepted:true
    })}).then(()=>setMessage("Agreement accepted and recorded.")).catch(e=>setMessage(errorMessage(e)))}>Accept agreement</Button>
    {message&&<p role="status" className="mt-3 text-sm text-navy">{message}</p>}
  </Card>;
}
