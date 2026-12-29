"use client";
import {useState} from "react";
import {api} from "@/lib/api/client";
import {useResource} from "@/lib/api/use-resource";
import {useCan} from "@/lib/auth/access";
import {Button} from "@/components/ui/primitives";
import {inputClass} from "@/components/ui/data-table";
import {InlineError} from "@/components/ui/states";
import {errorMessage} from "@/lib/api/worker";
export function QualificationActions({expert}:{expert:string}){
 const can=useCan(),orders=useResource(()=>can("tasks.assign")&&can("orders.files")?api<{id:string;name:string}[]>("/admin/qualification-orders"):Promise.resolve([]));
 const [busy,setBusy]=useState(false),[failure,fail]=useState<string|null>(null),[notice,notify]=useState("");
 async function send(path:string,body:unknown){setBusy(true);fail(null);notify("");try{await api(`/admin/workers/${expert}/${path}`,{method:"POST",body:JSON.stringify(body)});notify("Saved");orders.reload();}catch(e){fail(errorMessage(e));}finally{setBusy(false);}}
 if(!expert)return null;
 return <div className="mt-5 space-y-4 border-t border-line pt-4"><InlineError message={failure}/>{notice&&<p role="status" className="text-xs">{notice}</p>}
 {can("assessments.edit")&&can("orders.files")&&<Button disabled={busy} variant="secondary" onClick={()=>void send("preshift",{})}>Generate pre-shift assessment</Button>}
 {can("tasks.assign")&&can("orders.files")&&<details><summary className="cursor-pointer text-sm font-semibold">Assign supervised task</summary><form className="mt-3 grid items-end gap-3 sm:grid-cols-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void send("supervised-task",{order_id:f.get("order_id"),due_at:new Date(String(f.get("due_at"))).toISOString(),estimated_pay:f.get("pay"),currency:f.get("currency")});}}><select required name="order_id" aria-label="Order" className={inputClass}><option value="">Choose order</option>{orders.data?.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select><input required type="datetime-local" name="due_at" aria-label="Due" className={inputClass}/><input name="pay" type="number" min="0" step="0.01" required placeholder="Expert pay" aria-label="Expert pay" className={inputClass}/><input required name="currency" defaultValue="USD" pattern="[A-Z]{3}" aria-label="Currency" className={inputClass}/><Button disabled={busy}>Assign</Button></form></details>}
 {can("workers.edit")&&<details><summary className="cursor-pointer text-sm font-semibold">Record training module</summary><form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void send("modules",{module_key:f.get("module"),evidence:{notes:f.get("notes")}});}}><input required name="module" placeholder="Module" aria-label="Module" className={`${inputClass} flex-1`}/><input required minLength={10} name="notes" placeholder="Reviewer evidence" aria-label="Reviewer evidence" className={`${inputClass} flex-1`}/><Button disabled={busy}>Record completion</Button></form></details>}
 </div>;
}
export function ExpertQualification(){
 const state=useResource(()=>api<{previously_approved:boolean;milestones:Record<string,unknown>}>('/worker/qualification'));
 if(!state.data)return null;
 return <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{['theory','manual_practical','assisted_practical','supervised'].map(k=><div key={k} className="rounded-xl border border-line bg-surface px-4 py-3 text-xs"><span className="capitalize">{k.replaceAll('_',' ')}</span><strong className="mt-1 block text-navy">{state.data!.previously_approved?'Approved':state.data!.milestones[k]?'Passed':'Pending'}</strong></div>)}</div>;
}
