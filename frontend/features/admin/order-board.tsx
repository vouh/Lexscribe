"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import { adminQueue } from "@/lib/mock/admin";

const filters = ["All", "Needs assignment", "In progress", "In review"] as const;
type Filter = (typeof filters)[number];

export function AdminOrderBoard() {
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const visible = useMemo(() => adminQueue.filter((order) => {
    const stage = order.stage.toLowerCase();
    const matchesFilter = filter === "All" || (filter === "Needs assignment" ? stage.includes("assignment") : filter === "In review" ? stage.includes("review") || stage.includes("approval") : !stage.includes("assignment") && !stage.includes("review") && !stage.includes("approval"));
    const needle = query.trim().toLowerCase();
    return matchesFilter && (!needle || `${order.id} ${order.matter} ${order.service} ${order.assignee}`.toLowerCase().includes(needle));
  }), [filter, query]);

  return <Card className="min-w-0"><CardTitle action={<span className="text-xs font-semibold text-muted">{visible.length} sample items</span>}>Order operations</CardTitle>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filter admin orders">{filters.map((item) => <button type="button" key={item} aria-pressed={filter === item} onClick={() => setFilter(item)} className={`shrink-0 rounded-pill px-3 py-1.5 text-xs font-semibold ${filter === item ? "bg-navy text-white" : "border border-line bg-white text-muted"}`}>{item}</button>)}</div><label className="flex h-9 min-w-[190px] items-center gap-2 rounded-btn border border-line px-3 text-muted"><Search className="size-4" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search operations" placeholder="Search orders" className="w-full bg-transparent text-xs text-navy outline-none" /></label></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Matter</th><th className="px-3 py-3">Service</th><th className="px-3 py-3">Workflow</th><th className="px-3 py-3">Due</th><th className="px-3 py-3">Assigned to</th><th className="px-3 py-3" /></tr></thead><tbody>{visible.map((item) => <tr key={item.id} className="border-b border-line last:border-0"><td className="px-3 py-4"><span className="font-semibold text-navy">{item.matter}</span><span className="mt-1 block text-xs text-muted">{item.id}</span></td><td className="px-3 py-4 text-navy-soft">{item.service}</td><td className="px-3 py-4"><Badge tone={item.tone}>{item.stage}</Badge></td><td className="px-3 py-4 text-navy-soft">{item.due}</td><td className="px-3 py-4 text-navy-soft">{item.assignee}</td><td className="px-3 py-4"><button type="button" disabled title="Order actions will be enabled by the operations API" className="text-xs font-bold text-muted disabled:cursor-not-allowed">Open</button></td></tr>)}</tbody></table>{visible.length === 0 && <p className="py-10 text-center text-sm text-muted">No orders match those filters.</p>}</div>
  </Card>;
}
