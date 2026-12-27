import {
  BarChart3,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileText,
  Bell,
  CircleCheck,
  Library,
  History,
  Home,
  Inbox,
  type LucideIcon,
  Settings,
  Tag,
  Trophy,
  Users,
  Wallet,
  MessageSquareText,
  Receipt,
  UserCog,
} from "lucide-react";

export type Role = "admin" | "client" | "worker";

export type NavItem = { label: string; href: string; icon: LucideIcon };
export type NavSection = { title: string; items: NavItem[] };

export const roleMeta: Record<Role, { label: string; home: string; eyebrow: string }> = {
  admin: { label: "Admin Dashboard", home: "/admin", eyebrow: "Admin Dashboard" },
  client: { label: "Client Dashboard", home: "/client", eyebrow: "Client Dashboard" },
  worker: { label: "Worker Dashboard", home: "/worker", eyebrow: "Worker Dashboard" },
};

/** Shared System section for client (settings are admin-only). */
const clientSystem: NavSection = {
  title: "System",
  items: [
    { label: "Resources", href: "/client/resources", icon: Library },
    { label: "Support", href: "/client/support", icon: MessageSquareText },
    { label: "Notifications", href: "/client/notifications", icon: Bell },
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
        { label: "Work History", href: "/worker/work-history", icon: History },
      ],
    },
    {
      title: "My Account",
      items: [
        { label: "Earnings", href: "/worker/earnings", icon: Wallet },
        { label: "Leaderboard", href: "/worker/leaderboard", icon: Trophy },
      ],
    },
    {
      title: "System",
      items: [
        { label: "Resources", href: "/worker/resources", icon: Library },
        { label: "Support", href: "/worker/support", icon: MessageSquareText },
        { label: "Notifications", href: "/worker/notifications", icon: Bell },
      ],
    },
  ],
  admin: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/admin", icon: Home },
        { label: "Tasks", href: "/admin/tasks", icon: ClipboardList },
        { label: "Orders", href: "/admin/orders", icon: ClipboardList },
        { label: "Workers", href: "/admin/workers", icon: Users },
        { label: "Clients", href: "/admin/clients", icon: Users },
        { label: "QA Analytics", href: "/admin/qa", icon: BarChart3 },
        { label: "Leaderboard", href: "/admin/leaderboard", icon: Trophy },
        { label: "Work History", href: "/admin/work-history", icon: History },
      ],
    },
    {
      title: "Quality & Training",
      items: [
        { label: "Assessments", href: "/admin/assessments", icon: ClipboardCheck },
        { label: "Assessment Scores", href: "/admin/assessments/scores", icon: BarChart3 },
      ],
    },
    {
      title: "Finance",
      items: [
        { label: "Wallets", href: "/admin/wallets", icon: Wallet },
        { label: "Pricing & Pay Tiers", href: "/admin/payment-tiers", icon: Tag },
        { label: "Payroll", href: "/admin/payroll", icon: Wallet },
        { label: "Payments & Margins", href: "/admin/finance", icon: CreditCard },
      ],
    },
    {
      title: "Management",
      items: [
        { label: "Contact Messages", href: "/admin/contact-messages", icon: Inbox },
        { label: "Support", href: "/admin/support", icon: MessageSquareText },
        { label: "Notifications", href: "/admin/notification-inbox", icon: Bell },
        { label: "Users & Roles", href: "/admin/users", icon: UserCog },
        { label: "Resources", href: "/admin/resources", icon: Library },
        { label: "Format Rules", href: "/admin/rules", icon: FileText },
        { label: "Audit Logs", href: "/admin/audit", icon: History },
        { label: "Notification Templates", href: "/admin/notifications", icon: Bell },
      ],
    },
    {
      title: "System",
      items: [{ label: "Settings", href: "/admin/settings", icon: Settings }],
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

/** Footer "My Profile" destination per role (qualification profile for workers). */
export const profileHrefByRole: Record<Role, string> = {
  worker: "/worker/profile",
  admin: "/admin/profile",
  client: "/client/profile",
};

/** Topbar titles for routes that are not sidebar items (longest match wins). */
export const topbarTitles: { href: string; label: string }[] = [
  { href: "/worker/workspace", label: "Transcript editor" },
  { href: "/admin/profile", label: "My Profile" },
  { href: "/client/profile", label: "My Profile" },
  { href: "/worker/profile", label: "My Profile" },
];
