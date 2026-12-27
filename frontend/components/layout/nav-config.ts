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
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Tag,
  Trophy,
  Upload,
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
const systemPlaceholder: NavSection = {
  title: "System",
  items: [{ label: "Resources", href: "/formats", icon: Library }],
};

// Sidebar navigation per role. Worker routes match SDD Area 3 / Dev 2 plan.
// Admin/client items that are not built yet still use "#…" anchors.
export const navByRole: Record<Role, NavSection[]> = {
  // Owner: Dev 2 (Kibiru) — frontend/app/(worker)/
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
      items: [{ label: "Resources", href: "/worker/resources", icon: Library }],
    },
  ],
  // Admin shell: Dev 1 owns placeholders (#…). Dev 2 only links pages that already exist.
  admin: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/admin", icon: Home },
        { label: "Command Center", href: "/admin/command", icon: LayoutDashboard },
        { label: "Tasks", href: "/admin/tasks", icon: ClipboardList },
        { label: "Orders", href: "/admin/orders", icon: ClipboardList },
        { label: "Assignments", href: "/admin/tasks", icon: CircleCheck },
        { label: "Worker Qualifications", href: "/admin/workers", icon: Users },
        { label: "Redaction Approvals", href: "/admin/redactions", icon: ShieldCheck },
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
        { label: "Payment Tiers", href: "/admin/payment-tiers", icon: Tag },
        { label: "Payroll", href: "/admin/payroll", icon: Wallet },
        { label: "Payments & Invoices", href: "/admin/orders", icon: CreditCard },
      ],
    },
    {
      title: "Management",
      items: [
        { label: "Contact Messages", href: "/admin/contact-messages", icon: Inbox },
        { label: "Users & Roles", href: "/admin/users", icon: UserCog },
        { label: "Resources", href: "/admin/resources", icon: Library },
        { label: "Pricing & Rules", href: "/admin/payment-tiers", icon: Tag },
        { label: "Audit Logs", href: "/admin/audit", icon: FileText },
        { label: "Notification Templates", href: "#notifications", icon: Bell },
      ],
    },
    {
      title: "System",
      items: [{ label: "Settings", href: "/admin/settings", icon: Settings }],
    },
  ],
  // Owner: Dev 1 (Ndung'u) — frontend/app/(client)/
  client: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/client", icon: Home },
        { label: "New Order", href: "/client/new-order", icon: Upload },
        { label: "My Orders", href: "/client/orders", icon: ClipboardList },
        { label: "Invoices", href: "/client/invoices", icon: Receipt },
      ],
    },
    systemPlaceholder,
  ],
};

/** Footer "My Profile" destination per role (qualification profile for workers). */
export const profileHrefByRole: Record<Role, string> = {
  worker: "/worker/profile",
  admin: "#profile",
  client: "#profile",
};

/** Topbar titles for routes that are not sidebar items (longest match wins). */
export const topbarTitles: { href: string; label: string }[] = [
  { href: "/worker/workspace", label: "Transcript editor" },
];
