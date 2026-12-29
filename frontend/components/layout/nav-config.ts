import {
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileText,
  Bell,
  ChartLine,
  CircleCheck,
  Library,
  History,
  Home,
  Inbox,
  type LucideIcon,
  Settings,
  SlidersHorizontal,
  Users,
  Wallet,
  MessageSquareText,
  Receipt,
} from "lucide-react";
import { ROLES_PAGE } from "@/lib/auth/access";
import { ENGINE_HOME, ENGINE_PAGES } from "@/lib/engine-pages";

export type Role = "admin" | "client" | "worker";

/** `needs`: staff see the item, and may open its pages, with at least one of these permissions. */
export type NavItem = { label: string; href: string; icon: LucideIcon; needs?: string[] };
export type NavSection = { title: string; items: NavItem[] };

export const roleMeta: Record<Role, { label: string; home: string; eyebrow: string }> = {
  admin: { label: "Admin Dashboard", home: "/admin", eyebrow: "Admin Dashboard" },
  client: { label: "Client Dashboard", home: "/client", eyebrow: "Client Dashboard" },
  worker: { label: "Expert Dashboard", home: "/worker", eyebrow: "Expert Dashboard" },
};

/** Shared System section for client (settings are admin-only). */
const clientSystem: NavSection = {
  title: "System",
  items: [
    { label: "Resources", href: "/client/resources", icon: Library },
    { label: "Support", href: "/client/support", icon: MessageSquareText },
    { label: "Notifications", href: "/client/notifications", icon: Bell },
    { label: "Issues", href: "/client/issues", icon: ClipboardList },
  ],
};

// Sidebar navigation per role. Worker routes match SDD Area 3 / Dev 2 plan.
export const navByRole: Record<Role, NavSection[]> = {
  worker: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/worker", icon: Home },
        { label: "Tasks", href: "/worker/tasks", icon: Inbox },
        { label: "Submitted Tasks", href: "/worker/submitted", icon: CircleCheck },
        { label: "My Reviews", href: "/worker/reviews", icon: MessageSquareText },
        { label: "Assessments", href: "/worker/assessments", icon: ClipboardCheck },
      ],
    },
    {
      title: "My Account",
      items: [
        { label: "Earnings", href: "/worker/earnings", icon: Wallet },
      ],
    },
    {
      title: "System",
      items: [
        { label: "Resources", href: "/worker/resources", icon: Library },
        { label: "Support", href: "/worker/support", icon: MessageSquareText },
        { label: "Notifications", href: "/worker/notifications", icon: Bell },
        { label: "Issues", href: "/worker/issues", icon: ClipboardList },
      ],
    },
  ],
  admin: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/admin", icon: Home, needs: ["dashboard.view"] },
        { label: "Tasks", href: "/admin/tasks", icon: ClipboardList, needs: ["tasks.view"] },
        { label: "Orders", href: "/admin/orders", icon: ClipboardList, needs: ["orders.view"] },
        { label: "Experts", href: "/admin/workers", icon: Users, needs: ["workers.view"] },
        { label: "Clients", href: "/admin/clients", icon: Users, needs: ["clients.view"] },
        { label: "History", href: "/admin/history", icon: History, needs: ["history.view"] },
        { label: "QA Review", href: "/admin/qa", icon: CircleCheck, needs: ["qa.view"] },
      ],
    },
    {
      title: "Quality & Training",
      items: [
        { label: "Assessments", href: "/admin/assessments", icon: ClipboardCheck, needs: ["assessments.view"] },
      ],
    },
    {
      title: "Management",
      items: [
        { label: "Issues", href: "/admin/issues", icon: ClipboardList, needs: ["issues.view"] },
        { label: "Leads", href: "/admin/leads", icon: Users, needs: ["leads.view"] },
        { label: "Social operations", href: "/admin/social", icon: ClipboardList, needs: ["content.view", "rota.view"] },
        { label: "Analytics", href: "/admin/analytics", icon: ChartLine, needs: ["dashboard.view"] },
        { label: "Finance", href: "/admin/finance", icon: CreditCard, needs: ["finance.view"] },
        { label: "Enquiries", href: "/admin/contact-messages", icon: Inbox, needs: ["enquiries.view"] },
        { label: "Support", href: "/admin/support", icon: MessageSquareText, needs: ["support.view"] },
        { label: "Notifications", href: "/admin/notification-inbox", icon: Bell },
        { label: "Resources", href: "/admin/resources", icon: Library, needs: ["resources.view"] },
      ],
    },
    {
      title: "System",
      items: [
        { label: "Production settings", href: "/admin/production-settings", icon: SlidersHorizontal, needs: ["workers.view", "settings.view"] },
        { label: "Transcription Engine", href: "/admin/transcription-engine", icon: SlidersHorizontal, needs: ["finance.view", "settings.view"] },
        { label: "Settings", href: "/admin/settings", icon: Settings, needs: ["users.view", "audit.view", "settings.view", ROLES_PAGE] },
      ],
    },
  ],
  client: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/client", icon: Home },
        { label: "My Orders", href: "/client/orders", icon: ClipboardList },
        { label: "Delivered Transcripts", href: "/client/transcripts", icon: FileText },
        { label: "Invoices", href: "/client/invoices", icon: Receipt },
      ],
    },
    clientSystem,
  ],
};

/** Only the most specific matching sidebar destination is active. */
export function activeNavHref(pathname: string, role: Role): string | undefined {
  return navByRole[role].flatMap((section) => section.items)
    .filter(({ href }) => pathname === href || (href !== roleMeta[role].home && pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/** What an address needs, from the menu item it belongs to. The overview covers only itself. */
export function pageNeeds(pathname: string, role: Role): string[] | undefined {
  const href = activeNavHref(pathname, role);
  return navByRole[role].flatMap((section) => section.items).find((item) => item.href === href)?.needs;
}

/** Footer "My Profile" destination per role (qualification profile for workers). */
export const profileHrefByRole: Record<Role, string> = {
  worker: "/worker/profile",
  admin: "/admin/profile",
  client: "/client/profile",
};

/** Topbar titles for routes that are not sidebar items (longest match wins). */
export const topbarTitles: { href: string; label: string }[] = [
  { href: "/worker/workspace", label: "Transcript editor" },
  ...ENGINE_PAGES.map(({ slug, label }) => ({ href: `${ENGINE_HOME}/${slug}`, label })),
  { href: "/admin/profile", label: "My Profile" },
  { href: "/client/profile", label: "My Profile" },
  { href: "/worker/profile", label: "My Profile" },
];
