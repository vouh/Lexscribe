"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ComponentType, ReactNode } from "react";
import { useCan } from "@/lib/auth/access";
import { cn } from "@/lib/utils";

export type PageTab = { key: string; label: string; View: ComponentType; InlineView?: ComponentType<{ navigation: ReactNode }>; /** Shown on the right of the tabs row. */ Aside?: ComponentType; /** Staff see the tab with at least one of these permissions. */ needs?: string[] };

/** One page with several sections. The open section is kept in the address as ?tab=, so it can be linked to. */
export function PageTabs({ label, tabs: every, aside }: { label: string; tabs: readonly PageTab[]; aside?: ReactNode }) {
  const pathname = usePathname();
  const can = useCan();
  const tabs = every.filter((tab) => can(...(tab.needs ?? [])));
  const wanted = useSearchParams().get("tab");
  const open = tabs.find((tab) => tab.key === wanted) ?? tabs[0];
  if (!open) return null;
  const { key: current, View, Aside, InlineView } = open;
  const navigation = <nav aria-label={label} className="flex w-fit shrink-0 gap-1 rounded-btn border border-line bg-surface p-1">
    {tabs.map((tab) => (
      <Link key={tab.key} href={`${pathname}?tab=${tab.key}`} aria-current={tab.key === current ? "page" : undefined}
        className={cn("grow whitespace-nowrap rounded-[7px] px-3 py-2.5 text-center text-sm font-semibold", tab.key === current ? "bg-amber text-on-accent" : "text-navy hover:bg-cream")}>{tab.label}</Link>
    ))}
  </nav>;
  if (aside) return <div className="space-y-3">
    <div className="flex items-start gap-3"><div className="min-w-0 flex-1 overflow-x-auto">{navigation}</div><div className="shrink-0">{aside}</div></div>
    <View />
  </div>;
  if (InlineView) return <InlineView navigation={navigation} />;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={label} className="flex w-fit max-w-full flex-wrap gap-1 rounded-btn border border-line bg-surface p-1">
          {tabs.map((tab) => (
            <Link key={tab.key} href={`${pathname}?tab=${tab.key}`} aria-current={tab.key === current ? "page" : undefined}
              className={cn("grow rounded-[7px] px-5 py-2.5 text-center text-sm font-semibold", tab.key === current ? "bg-amber text-on-accent" : "text-navy hover:bg-cream")}>{tab.label}</Link>
          ))}
        </nav>
        {Aside && <Aside />}
      </div>
      <div><View /></div>
    </div>
  );
}
