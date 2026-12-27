"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ComponentType } from "react";
import { cn } from "@/lib/utils";

export type PageTab = { key: string; label: string; View: ComponentType; /** Shown on the right of the tabs row. */ Aside?: ComponentType };

/** One page with several sections. The open section is kept in the address as ?tab=, so it can be linked to. */
export function PageTabs({ label, tabs }: { label: string; tabs: readonly PageTab[] }) {
  const pathname = usePathname();
  const wanted = useSearchParams().get("tab");
  const { key: current, View, Aside } = tabs.find((tab) => tab.key === wanted) ?? tabs[0];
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
