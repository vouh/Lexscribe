"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LayoutDashboard, Pencil, Star } from "lucide-react";

/** One identity layout for worker, client and admin profiles. Stats remain role-specific. */
export function ProfileHeader({ fullName, role, email, dashboardHref, editing, onEdit, stats }: {
  fullName: string; role: string; email: string; dashboardHref: string;
  editing: boolean; onEdit: () => void; stats: { label: string; value: ReactNode }[];
}) {
  const initials = fullName.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "?";
  return <>
    <div className="relative h-44 overflow-hidden rounded-card bg-gradient-to-br from-[#1d224c] via-[#262b5a] to-[#1d224c] md:h-52" aria-hidden>
      <div className="absolute inset-0 bg-[radial-gradient(600px_200px_at_80%_0%,rgba(240,164,1,0.22),transparent_65%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(500px_220px_at_15%_100%,rgba(168,219,247,0.18),transparent_60%)]" />
    </div>
    <div className="relative -mt-24 px-4 md:-mt-28 md:px-10">
      <div className="relative rounded-card border border-line/60 bg-surface px-6 pb-8 pt-16 shadow-card">
        <div className="absolute -top-12 left-1/2 flex size-24 -translate-x-1/2 items-center justify-center rounded-full border-4 border-surface bg-gradient-to-br from-amber to-amber-hover text-3xl font-black text-on-accent shadow-xl" aria-hidden>
          {initials}<span className="absolute bottom-0.5 right-0.5 flex size-6 items-center justify-center rounded-full bg-sidebar text-amber"><Star size={13} fill="currentColor" /></span>
        </div>
        <Link href={dashboardHref} className="absolute left-6 top-5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.15em] text-violet hover:underline"><LayoutDashboard size={16} aria-hidden />Dashboard</Link>
        {!editing && <button type="button" onClick={onEdit} className="absolute right-6 top-5 inline-flex items-center gap-2 rounded-btn bg-amber px-4 py-2 text-xs font-semibold text-on-accent hover:bg-amber-hover"><Pencil size={14} aria-hidden />Edit</button>}
        <div className="mt-2 text-center">
          <h1 className="break-words font-display text-3xl font-bold tracking-tight text-navy md:text-4xl">{fullName}</h1>
          <p className="mt-1.5 text-sm capitalize text-muted">{role.replaceAll("_", " ")}</p>
          <p className="mt-3 break-all text-sm text-navy-soft">{email}</p>
        </div>
        <div className="mx-2 mb-6 mt-7 border-t border-line md:mx-10" />
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">{stats.map(stat => <div key={stat.label} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
          <dt className="text-[10px] font-bold uppercase tracking-[0.15em] text-muted">{stat.label}</dt>
          <dd className="order-first break-words font-display text-2xl font-bold tracking-tight text-navy [overflow-wrap:anywhere]">{stat.value}</dd>
        </div>)}</dl>
      </div>
    </div>
  </>;
}
