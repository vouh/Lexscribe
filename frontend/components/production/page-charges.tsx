"use client";
import {useState} from 'react';
import {api} from '@/lib/api/client';
import {useResource} from '@/lib/api/use-resource';
import {Button,Card} from '@/components/ui/primitives';
import {InlineError} from '@/components/ui/states';
import {errorMessage} from '@/lib/api/worker';
import {money} from '@/lib/order-labels';

export function PageCharges({orderId}:{orderId:string}) {
  const {data,reload}=useResource(()=>api<{id:string;billing_code:string;amount:string;currency:string;approved:boolean;paid:boolean;pages:number;cap:number}[]>(`/client/orders/${orderId}/page-charges`),[orderId],10000);
  const [failure,fail]=useState<string|null>(null),[busy,wait]=useState(false);
  if(!data?.length)return null;
  return <Card><InlineError message={failure}/>{data.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2"><span>Additional pages · {c.pages-c.cap}<span className="ml-3 font-semibold">{money(c.amount,c.currency)}</span></span>{c.paid?<span className="text-success-ink">Paid</span>:<Button disabled={busy} onClick={async()=>{wait(true);fail(null);try{const path=`/client/orders/${orderId}/page-charges/${c.id}`;if(!c.approved){await api(`${path}/approve`,{method:'POST'});reload();}else{const result=await api<{url:string}>(`${path}/checkout`,{method:'POST'});window.location.assign(result.url);}}catch(e){fail(errorMessage(e));}finally{wait(false);}}}>{c.approved?'Pay additional pages':'Accept additional-page quotation'}</Button>}</div>)}</Card>;
}

/** The client can say the transcript is right. Asking for a change has its own card, and a corrected version asks again. */
export function DeliveryResponse({orderId}:{orderId:string}) {
  const saved=useResource(()=>api<{response:string|null}>(`/client/orders/${orderId}/delivery-response`),[orderId],10000);
  const [failure,fail]=useState<string|null>(null),[busy,wait]=useState(false);
  async function accept(){wait(true);fail(null);try{await api(`/client/orders/${orderId}/delivery-response`,{method:'POST',body:JSON.stringify({response:'accepted'})});saved.reload();}catch(e){fail(errorMessage(e));}finally{wait(false);}}
  const response=saved.data?.response;
  if(!saved.data||response==='disputed')return null;
  return <Card><InlineError message={failure}/>{response==='accepted'?<p className="text-success-ink">Transcript accepted</p>:<div className="flex flex-wrap items-center justify-between gap-3"><span>Is everything correct?</span><Button disabled={busy} onClick={()=>void accept()}>Accept transcript</Button></div>}</Card>;
}
