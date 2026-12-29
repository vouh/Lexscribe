"use client";
import {useState} from "react";
import {api} from "@/lib/api/client";
import {useResource} from "@/lib/api/use-resource";
import {Button,Card} from "@/components/ui/primitives";
import {inputClass} from "@/components/ui/data-table";
import {InlineError} from "@/components/ui/states";
import {errorMessage} from "@/lib/api/worker";
type Target={id:string;name:string};
type Hold={id:string;order_id:string|null;client_id:string|null;reason:string;active:boolean};
export function LegalHolds(){
 const targets=useResource(()=>api<{orders:Target[];clients:Target[]}>('/admin/launch/retention/targets'));
 const state=useResource(()=>api<{holds:Hold[]}>('/admin/launch/retention'));
 const [kind,setKind]=useState('order'),[failure,fail]=useState<string|null>(null),[busy,wait]=useState(false),[releasing,setReleasing]=useState('');
 async function run(path:string,body:unknown){wait(true);fail(null);try{await api('/admin/launch/retention/holds'+path,{method:'POST',body:JSON.stringify(body)});state.reload();setReleasing('');}catch(e){fail(errorMessage(e));}finally{wait(false);}}
 return <Card><h2 className="mb-3 font-semibold">Legal holds</h2><InlineError message={failure}/><form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run('',{[kind+'_id']:f.get('target'),reason:f.get('reason')});}}><select value={kind} onChange={e=>setKind(e.target.value)} aria-label="Hold scope" className={`${inputClass} w-auto!`}><option value="order">Order</option><option value="client">Client</option></select><select key={kind} required name="target" aria-label="Hold target" className={`min-w-48 ${inputClass} flex-1`}><option value="">Choose {kind}</option>{(kind==='order'?targets.data?.orders:targets.data?.clients)?.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><input required minLength={10} name="reason" placeholder="Reason" aria-label="Hold reason" className={`min-w-48 ${inputClass} flex-1`}/><Button disabled={busy}>Add hold</Button></form>
 {state.data?.holds.filter(h=>h.active).map(h=><div key={h.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm"><span><strong>{h.order_id?targets.data?.orders.find(t=>t.id===h.order_id)?.name:targets.data?.clients.find(t=>t.id===h.client_id)?.name}</strong><span className="ml-3 text-muted">{h.reason}</span></span><Button variant="secondary" onClick={()=>setReleasing(h.id)}>Release hold</Button>{releasing===h.id&&<form className="flex w-full gap-2" onSubmit={e=>{e.preventDefault();void run('/'+h.id+'/release',{reason:new FormData(e.currentTarget).get('reason')});}}><input required minLength={10} name="reason" aria-label="Release reason" placeholder="Release reason" className={inputClass}/><Button disabled={busy}>Confirm</Button></form>}</div>)}</Card>;
}
