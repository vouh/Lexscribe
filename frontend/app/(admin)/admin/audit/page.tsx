"use client";

import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
type Row={id:string;action:string;actor_id:string|null;entity_id:string;created_at:string};
export default function AuditPage(){
  const {data,error,loading,reload}=useResource(()=>api<Row[]>("/admin/audit"));
  if(loading&&!data)return <LoadingCard rows={4}/>;
  if(error)return <ErrorCard error={error} onRetry={reload}/>;
  return <Card><h1 className="font-display text-2xl text-navy">Audit log</h1>
    <div className="overflow-x-auto"><table className="mt-4 w-full text-left text-sm text-navy">
      <thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Record</th></tr></thead>
      <tbody>{data?.map(r=><tr key={r.id} className="border-t border-line"><td className="py-2">{new Date(r.created_at).toLocaleString()}</td>
        <td>{r.action}</td><td>{r.actor_id??"System"}</td><td>{r.entity_id}</td></tr>)}</tbody>
    </table></div></Card>;
}
