import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileText,
  Bell,
  CircleCheck,
  HelpCircle,
  History,
  Home,
  Inbox,
  type LucideIcon,
  LayoutDashboard,
  PenLine,
  Settings,
  ShieldCheck,
  Tag,
  Trophy,
  Upload,
  UserRound,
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

/** Shared System section for roles that do not yet have dedicated settings/help routes. */
const systemPlaceholder: NavSection = {
  title: "System",
  items: [
    { label: "Settings", href: "#settings", icon: Settings },
    { label: "Help & Support", href: "#help", icon: HelpCircle },
  ],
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
        { label: "Job Queue", href: "/worker/queue", icon: Inbox },
        { label: "Transcript Editor", href: "/worker/workspace", icon: PenLine },
        { label: "QA Feedback", href: "/worker/qa-feedback", icon: MessageSquareText },
        { label: "Matter Glossary", href: "/worker/glossary", icon: BookOpen },
        { label: "Assessments", href: "/worker/assessments", icon: ClipboardCheck },
        { label: "Work History", href: "/worker/work-history", icon: History },
      ],
    },
    {
      title: "My Account",
      items: [
        { label: "Earnings", href: "/worker/earnings", icon: Wallet },
        { label: "Leaderboard", href: "/worker/leaderboard", icon: Trophy },
        { label: "My Profile", href: "/worker/profile", icon: UserRound },
      ],
    },
    {
      title: "System",
      items: [
        { label: "Settings", href: "/worker/settings", icon: Settings },
        { label: "Help & Support", href: "/worker/help", icon: HelpCircle },
      ],
    },
  ],
  // Admin UI: Dev 1 owns shell; Dev 2 (Kibiru) added assessment / command intel pages.
  admin: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/admin", icon: Home },
        { label: "Command Center", href: "/admin/command", icon: LayoutDashboard },
        { label: "Orders", href: "#orders", icon: ClipboardList },
        { label: "Assignments", href: "#assignments", icon: CircleCheck },
        { label: "Workers & CSR", href: "#workers", icon: Users },
        { label: "Redaction Approvals", href: "#redactions", icon: ShieldCheck },
        { label: "QA Analytics", href: "#qa", icon: BarChart3 },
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
        { label: "Payroll & Margins", href: "#payroll", icon: Wallet },
        { label: "Payments & Invoices", href: "#payments", icon: CreditCard },
      ],
    },
    {
      title: "Management",
      items: [
        { label: "Users & Roles", href: "/admin/users", icon: UserCog },
        { label: "Pricing & Rules", href: "#pricing", icon: Tag },
        { label: "Audit Logs", href: "#audit", icon: FileText },
        { label: "Notification Templates", href: "#notifications", icon: Bell },
      ],
    },
    systemPlaceholder,
  ],
  // Owner: Dev 1 (Ndung'u) — frontend/app/(client)/
  client: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/client", icon: Home },
        { label: "New Order", href: "#new-order", icon: Upload },
        { label: "My Orders", href: "#orders", icon: ClipboardList },
        { label: "Invoices", href: "#invoices", icon: Receipt },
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
