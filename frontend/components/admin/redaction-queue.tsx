"use client";
import {useState} from "react";
import {api} from "@/lib/api/client";
import {useResource} from "@/lib/api/use-resource";
import {useCan} from "@/lib/auth/access";
import {Button,Card} from "@/components/ui/primitives";
import {inputClass} from "@/components/ui/data-table";
import {InlineError} from "@/components/ui/states";
import {errorMessage} from "@/lib/api/worker";
type Row={assignment_id:string;matter_name:string;source_current:boolean;tag_count:number;entries:{tag_type:string;value:string|null;page:number|null;line:number|null}[];request:{status:string;redacted_text:string|null}|null};
export function RedactionQueue(){
 const can=useCan(),state=useResource(()=>can("qa.view")&&can("orders.files")?api<Row[]>("/admin/redactions"):Promise.resolve([]));
 const [failure,fail]=useState<string|null>(null),[busy,wait]=useState(false);
 if(!state.data?.length)return null;
 return <Card><details><summary className="cursor-pointer text-sm font-semibold">Redaction approvals · {state.data.filter(r=>r.request?.status==='pending_approval').length}</summary><InlineError message={failure}/>{state.data.map(row=><details key={row.assignment_id} className="mt-3 border-t border-line pt-3"><summary className="cursor-pointer text-sm">{row.matter_name} · {row.request?.status.replaceAll('_',' ')} · {row.tag_count} tags</summary><div className="mt-3 max-h-64 overflow-auto rounded-lg bg-cream p-3 text-xs">{row.entries.map((t,i)=><p key={i}>{t.tag_type} · {t.value??'Not located'} · page {t.page??'—'}, line {t.line??'—'}</p>)}{row.request?.redacted_text&&<pre className="mt-3 whitespace-pre-wrap">{row.request.redacted_text}</pre>}</div>{can('qa.approve')&&row.request?.status==='pending_approval'&&<form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);wait(true);fail(null);try{await api(`/admin/redactions/${row.assignment_id}/decide`,{method:'POST',body:JSON.stringify({approve:f.get('decision')==='approve',notes:f.get('notes'),include_timestamps:false})});state.reload();}catch(e){fail(errorMessage(e));}finally{wait(false);}}}><select name="decision" aria-label="Redaction decision" className={`${inputClass} w-auto!`}><option value="approve">Approve</option><option value="reject">Return for changes</option></select><input required minLength={5} name="notes" placeholder="Review notes" aria-label="Review notes" className={`${inputClass} flex-1`}/><label className="flex items-center gap-2 text-xs"><input type="checkbox" required/>Reviewed tags and redacted text</label><Button disabled={busy||!row.source_current}>Save review</Button></form>}</details>)}</details></Card>;
}
