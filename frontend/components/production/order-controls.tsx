"use client";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";
import { Button, Card } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { InlineError } from "@/components/ui/states";

type Controls={details:Record<string,unknown>;confirmed:boolean;allowed_countries:string[];excluded_experts:string[];page_cap:number|null;extra_page_rate:string|null;final_page_count:number|null;redacted_copy_required:boolean;redaction_categories:string[];certification_required:boolean};
const REDACTION_CATEGORIES=['SSN','DL','PASSPORT','TAXID','FINANCIAL','DOB','ADDRESS','MINOR','OTHER'];
const textFields=[['court','Court'],['cause_number','Cause number'],['county','County'],['speaker_names','Speakers'],['language','Language'],['exhibit_handling','Exhibits'],['multi_volume','Volumes']];
type Term={term:string;expansion?:string|null;category?:string|null};
const terms=(saved:unknown)=>(Array.isArray(saved)?saved:[]) as Term[];
const glossaryText=(saved:unknown)=>terms(saved).map(t=>t.expansion?`${t.term} = ${t.expansion}`:t.term).join('\n');
/** One term per line, with its meaning after an equals sign. A term keeps the category it already had. */
function readGlossary(text:string,saved:unknown){
  return text.split('\n').map(line=>line.trim()).filter(Boolean).map(line=>{
    const [term,...rest]=line.split('='),name=term.trim(),expansion=rest.join('=').trim();
    const category=terms(saved).find(t=>t.term===name)?.category;
    return {term:name,...(expansion?{expansion}:{}),...(category?{category}:{})};
  }).filter(t=>t.term);
}
export function OrderControls({orderId,onSaved}:{orderId:string;onSaved:()=>void}) {
  const can=useCan(),resource=useResource(()=>api<Controls>(`/admin/orders/${orderId}/production-controls`),[orderId]);
  const experts=useResource(()=>can("orders.edit")&&can("orders.files")?api<{id:string;name:string}[]>("/admin/production-experts"):Promise.resolve([]));
  const [failure,fail]=useState<string|null>(null),[busy,wait]=useState(false);
  async function save(path:string,body:unknown){wait(true);fail(null);try{await api(`/admin/orders/${orderId}/${path}`,{method:'PUT',body:JSON.stringify(body)});resource.reload();onSaved();}catch(e){fail(errorMessage(e));}finally{wait(false);}}
  if(!can('orders.edit')||!resource.data)return null;
  const c=resource.data,d=c.details;
  return <Card><details><summary className="cursor-pointer font-semibold">Production details <span className="text-xs font-normal text-muted">{c.confirmed?'Confirmed':'Needs review'}</span></summary><InlineError message={failure}/>
  <form key={JSON.stringify(c)} className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const values=Object.fromEntries(f);const glossary=readGlossary(String(f.get('glossary')??''),d.glossary);void save('production-controls',{...values,estimated_pages:f.get('estimated_pages')?Number(f.get('estimated_pages')):null,excluded_experts:f.getAll('excluded_experts'),speakers:Number(f.get('speakers')),timestamp_interval_seconds:Number(f.get('timestamp_interval_seconds')),filed_public:f.has('filed_public'),heavy_accents:f.has('heavy_accents'),redacted_copy_required:f.has('redacted_copy_required'),certification_required:f.has('certification_required'),allowed_countries:String(f.get('allowed_countries')).split(',').map(s=>s.trim()).filter(Boolean),redaction_categories:f.getAll('redaction_categories'),glossary});}}>
  {textFields.map(([name,label])=><label key={name} className="text-xs">{label}<input name={name} defaultValue={String(d[name]??(name==='language'?'English':''))} className={inputClass}/></label>)}
  <label className="text-xs">Speaker count<input name="speakers" required type="number" min={1} max={100} defaultValue={Number(d.speakers??1)} className={inputClass}/></label>
  <label className="text-xs">Estimated pages<input name="estimated_pages" type="number" min={1} defaultValue={Number(d.estimated_pages)||''} className={inputClass}/></label>
  <label className="text-xs">Excluded experts<select multiple name="excluded_experts" defaultValue={c.excluded_experts} className={inputClass}>{experts.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  <label className="text-xs">Audio quality<select name="audio_quality" defaultValue={String(d.audio_quality??'good')} className={inputClass}><option value="good">Good</option><option value="poor">Poor</option></select></label>
  <label className="text-xs">Timestamps<select name="timestamp_mode" defaultValue={String(d.timestamp_mode??'off')} className={inputClass}>{['off','periodic','speaker_change'].map(v=><option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label>
  <label className="text-xs">Timestamp interval (seconds)<input name="timestamp_interval_seconds" type="number" min={1} max={3600} defaultValue={Number(d.timestamp_interval_seconds??60)} className={inputClass}/></label>
  <label className="text-xs">Permitted countries<input name="allowed_countries" defaultValue={c.allowed_countries.join(', ')} placeholder="Comma-separated countries" className={inputClass}/></label>
  <fieldset className="text-xs sm:col-span-2"><legend>Redaction categories</legend><div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{REDACTION_CATEGORIES.map(value=><label key={value} className="flex items-center gap-1.5"><input type="checkbox" name="redaction_categories" value={value} defaultChecked={c.redaction_categories.includes(value)}/>{value}</label>)}</div></fieldset>
  <label className="text-xs sm:col-span-2">Glossary, one term per line<textarea name="glossary" rows={3} defaultValue={glossaryText(d.glossary)} placeholder="CPS = Child Protective Services" className={inputClass}/></label>
  <div className="flex flex-wrap items-center gap-4 text-xs sm:col-span-2 xl:col-span-4">{[['filed_public','Public filing',!!d.filed_public],['heavy_accents','Heavy accents',!!d.heavy_accents],['redacted_copy_required','Redacted copy',c.redacted_copy_required],['certification_required','Certification',c.certification_required]].map(([name,label,checked])=><label key={String(name)} className="flex items-center gap-2"><input type="checkbox" name={String(name)} defaultChecked={Boolean(checked)}/>{label}</label>)}<Button disabled={busy} className="ml-auto">Save details</Button></div>
  </form>
  {can('orders.quote')&&<form className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save('page-cap',{page_cap:f.get('cap')?Number(f.get('cap')):null,extra_page_rate:f.get('rate')||null});}}><label className="text-xs">Page cap<input type="number" name="cap" min={1} defaultValue={c.page_cap??''} className={inputClass}/></label><label className="text-xs">Extra-page rate<input type="number" name="rate" min="0.01" step="0.01" defaultValue={c.extra_page_rate??''} className={inputClass}/></label><Button variant="secondary" disabled={busy}>Save cap</Button></form>}
  {can('orders.send')&&<form className="mt-4 flex items-end gap-3" onSubmit={e=>{e.preventDefault();void save('page-count',{pages:Number(new FormData(e.currentTarget).get('pages'))});}}><label className="text-xs">Final page count<input required name="pages" type="number" min={1} defaultValue={c.final_page_count??''} className={inputClass}/></label><Button variant="secondary" disabled={busy}>Record pages</Button></form>}
  </details></Card>;
}
