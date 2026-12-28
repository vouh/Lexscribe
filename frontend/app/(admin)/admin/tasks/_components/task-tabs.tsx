"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CountBadge } from "@/components/ui/count-badge";
import { cn } from "@/lib/utils";

const TABS = [{ label: "All tasks", href: "/admin/tasks" }, { label: "Claims", href: "/admin/tasks/claims" }];

/** `claims`: how many workers are waiting for an answer. */
export function TaskTabs({ claims }: { claims: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Task sections" className="flex w-fit max-w-full shrink-0 gap-1 rounded-btn border border-line bg-surface p-1">
      {TABS.map(({ label, href }) => {
        const current = pathname === href;
        const waiting = href.endsWith("/claims") ? claims : 0;
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined} aria-label={waiting ? `${label}, ${waiting} waiting` : undefined}
            className={cn("flex grow items-center justify-center gap-2 whitespace-nowrap rounded-[7px] px-4 py-2 text-center text-sm font-semibold", current ? "bg-amber text-on-accent" : "text-navy hover:bg-cream")}>
            {label}<CountBadge count={waiting} />
          </Link>
        );
      })}
    </nav>
  );
}
