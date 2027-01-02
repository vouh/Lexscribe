"use client";
import Link from "next/link";
import {ClipboardCheck,FileText,Mail,ArrowUpRight} from "lucide-react";
import {api} from "@/lib/api/client";
import {useResource} from "@/lib/api/use-resource";
import {ErrorCard,LoadingCard} from "@/components/ui/states";
type Entry={id:string;title:string;detail:string;at:string|null;href:string;kind:string};
export function DashboardFeed({area}:{area:"admin"|"worker"}){
 const feed=useResource(()=>api<{activity:Entry[];actions:Entry[]}>(`/${area}/overview/feed`),[area],60000);
 if(feed.loading&&!feed.data)return <LoadingCard rows={3}/>;
 if(feed.error||!feed.data)return <ErrorCard error={feed.error} onRetry={feed.reload}/>;
 return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">{([['Latest activity',feed.data.activity],['Action needed',feed.data.actions]] as const).map(([heading,rows],index)=><section key={heading} className="min-w-0 rounded-2xl border border-line/70 bg-surface p-5 sm:p-6"><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-xl text-navy">{heading}</h2>{!index&&<Link href={`/${area}/notifications`} className="text-[10px] font-semibold uppercase tracking-widest text-violet">All alerts</Link>}{!!index&&rows.length>0&&<span className="rounded-full bg-warning-tint px-2 py-1 text-xs text-warning-ink">{rows.length}</span>}</div>{!rows.length?<p className="py-5 text-sm text-muted">{index?'You’re all caught up.':'No recent activity.'}</p>:<ul className="divide-y divide-line/50">{rows.map(row=>{const Icon=row.kind==='message'?Mail:row.kind==='order'?FileText:ClipboardCheck;return <li key={row.id}><Link href={row.href} className="group flex items-start gap-3 rounded-lg py-4 transition-colors hover:bg-cream focus-visible:outline-2 focus-visible:outline-violet"><span className={`mt-0.5 shrink-0 text-navy ${index?'p-1':'rounded-full border border-line p-2.5'}`}><Icon className="size-4" aria-hidden/></span><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-navy group-hover:text-violet">{row.title}</span><span className="mt-1 block truncate text-xs text-muted">{row.detail}</span></span>{row.at&&!index&&<time dateTime={row.at} className="mt-1 shrink-0 text-[10px] text-muted">{new Date(row.at).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</time>}{!!index&&<ArrowUpRight className="mt-1 size-3.5 shrink-0 text-muted" aria-hidden/>}</Link></li>;})}</ul>}</section>)}</div>;
}
