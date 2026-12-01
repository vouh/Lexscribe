"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Headphones } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { navByRole, roleMeta, type Role } from "./nav-config";

export function Sidebar({ role }: { role: Role }) {
  const pathname = usePathname();
  const sections = navByRole[role];

  const isActive = (href: string) =>
    href === roleMeta[role].home ? pathname === href : pathname.startsWith(href);

  return (
    <aside className="hidden w-64 shrink-0 flex-col bg-navy text-on-navy lg:flex">
      <div className="px-6 pt-6 pb-4">
        <Logo />
      </div>

      <nav className="flex-1 overflow-y-auto pb-6">
        {sections.map((section) => (
          <div key={section.title} className="mt-5">
            <p className="px-5 pb-2 text-xs font-bold uppercase tracking-[0.08em] text-on-navy-muted">
              {section.title}
            </p>
            <ul className="space-y-0.5">
              {section.items.map(({ label, href, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <li key={label} className="relative pr-4">
                    {active && <span className="absolute inset-y-0 left-0 w-1 rounded-r bg-amber" />}
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "ml-2 flex items-center gap-3 rounded-btn px-3 py-2.5 text-[15px] transition-colors",
                        active
                          ? "bg-white/10 font-semibold text-white"
                          : "text-on-navy/85 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      <Icon className="size-5 shrink-0" strokeWidth={1.8} />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4">
        <a
          href="#help"
          className="flex items-center gap-3 rounded-card border border-white/15 px-4 py-3 hover:bg-white/5"
        >
          <Headphones className="size-7 text-on-navy" strokeWidth={1.6} />
          <span className="flex-1">
            <span className="block text-sm font-semibold">Need Help?</span>
            <span className="block text-xs text-on-navy-muted">Our team is here 24/7</span>
          </span>
          <ArrowRight className="size-4" />
        </a>
      </div>
    </aside>
  );
}
