"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { Card, Button } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

export default function InvoicesPage() {
  const id=useSearchParams().get("order");
  return id ? <Invoice id={id} /> : <Invoices />;
}
function Invoices() {
  const {data,error,loading,reload}=useResource(productionApi.orders);
  if(loading&&!data)return <LoadingCard rows={3}/>;
  if(error)return <ErrorCard error={error} onRetry={reload}/>;
  return <Card><h1 className="font-display text-2xl text-navy">Invoices</h1>
    {data?.filter(o=>o.quote).map(o=><Link key={o.id} href={`/client/invoices?order=${o.id}`} className="my-3 block text-sm text-violet">
      {o.reference} · {o.quote?.currency} {o.quote?.amount} · {o.quote?.payment_status}
    </Link>)}
  </Card>;
}
function Invoice({id}:{id:string}) {
  const {data,error,loading,reload}=useResource(()=>productionApi.invoice(id),[id]);
  if(loading&&!data)return <LoadingCard rows={3}/>;
  if(error||!data)return <ErrorCard error={error} onRetry={reload}/>;
  return <Card><h1 className="font-display text-2xl text-navy">{data.receipt?"Payment receipt":"Quote / invoice"}</h1>
    <div className="my-4 space-y-2 text-navy"><p>{data.reference}</p><p>{data.client}</p>
      <p>Total · {data.quote.currency} {data.quote.amount}</p><p>Status · {data.quote.payment_status}</p></div>
    <Button onClick={()=>window.print()}>Print / save PDF</Button>
  </Card>;
}
