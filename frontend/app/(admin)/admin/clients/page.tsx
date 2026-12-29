"use client";

import { FloatingSearch } from "@/components/ui/floating-search";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminApi, type ManagedUser } from "@/lib/api/admin";
import { supportApi } from "@/lib/api/support";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { dateOnly, words } from "@/lib/order-labels";
import { errorMessage } from "@/lib/api/worker";
import { Users } from "lucide-react";

export default function ClientsPage() {
  const router = useRouter();
  const { data, error, loading, reload } = useResource(adminApi.users);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<ManagedUser | null>(null);
  const canChat = useCan()("support.edit");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const clients = data.filter((user) => user.role === "client" && (!status || user.status === status)
    && `${user.full_name} ${user.username} ${user.email}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-3">
      <FloatingSearch value={query} onChange={setQuery} label="Search clients" placeholder="Search clients" />
      <label className="text-sm text-navy"><span className="sr-only">Status</span><select className={`${inputClass} mt-0!`} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">All statuses</option><option value="active">Active</option><option value="pending">Pending</option><option value="suspended">Suspended</option>
      </select></label>
    </div>
    <Card>{!clients.length ? <EmptyState icon={Users} title="No clients found" description="" /> :
      <DataTable headers={["Client", "Username", "Joined", "Status", ""]}>
        {clients.map((user) => <tr key={user.id}>
          <td><span className="block font-semibold">{user.full_name}</span><span className="text-xs text-muted">{user.email}</span></td>
          <td>{user.username}</td><td>{dateOnly(user.created_at)}</td>
          <td><Badge tone={user.status === "active" ? "success" : user.status === "suspended" ? "error" : "warning"}>{words(user.status)}</Badge></td>
          <td><Button variant="secondary" className="px-3 py-1.5" onClick={() => { setSelected(user); setFailure(null); }} aria-label={`Details for ${user.full_name}`}>Details</Button></td>
        </tr>)}
      </DataTable>}</Card>
    {selected && <DashboardModal title={selected.full_name} onClose={() => { if (!busy) setSelected(null); }}>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted">Email</dt><dd className="break-all">{selected.email}</dd></div>
        <div><dt className="text-xs text-muted">Username</dt><dd>{selected.username}</dd></div>
        <div><dt className="text-xs text-muted">Joined</dt><dd>{dateOnly(selected.created_at)}</dd></div>
        <div><dt className="text-xs text-muted">Status</dt><dd>{words(selected.status)}</dd></div>
      </dl>
      <InlineError message={failure} />
      {canChat && <div className="mt-5"><Button disabled={busy || selected.status !== "active"} onClick={async () => {
        setBusy(true); setFailure(null);
        try { const thread = await supportApi.open(selected.id); router.push(`/admin/support?conversation=${thread.id}`); }
        catch (cause) { setFailure(errorMessage(cause)); }
        finally { setBusy(false); }
      }}>{busy ? "Opening..." : "Open support chat"}</Button></div>}
    </DashboardModal>}
  </div>;
}
