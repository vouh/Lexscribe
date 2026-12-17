import {
  BarChart3,
  BookOpen,
  ClipboardList,
  CreditCard,
  FileText,
  Bell,
  CircleCheck,
  HelpCircle,
  Home,
  Inbox,
  type LucideIcon,
  PenLine,
  Settings,
  ShieldCheck,
  Tag,
  Upload,
  UserRound,
  Users,
  Wallet,
  MessageSquareText,
  Receipt,
} from "lucide-react";

export type Role = "admin" | "client" | "worker";

export type NavItem = { label: string; href: string; icon: LucideIcon };
export type NavSection = { title: string; items: NavItem[] };

export const roleMeta: Record<Role, { label: string; home: string; eyebrow: string }> = {
  admin: { label: "Admin Dashboard", home: "/admin", eyebrow: "Admin Dashboard" },
  client: { label: "Client Dashboard", home: "/client", eyebrow: "Client Dashboard" },
  worker: { label: "Worker Dashboard", home: "/worker", eyebrow: "Worker Dashboard" },
};

const system: NavSection = {
  title: "System",
  items: [
    { label: "Settings", href: "#settings", icon: Settings },
    { label: "Help & Support", href: "#help", icon: HelpCircle },
  ],
};

// Sidebar navigation per role. Routes that are not built yet point at "#…" anchors.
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
      ],
    },
    {
      title: "My Account",
      items: [
        { label: "Earnings", href: "/worker/earnings", icon: Wallet },
        { label: "Qualifications & CSR", href: "/worker/profile", icon: UserRound },
      ],
    },
    system,
  ],
  // Owner: Dev 1 (Ndung'u) — frontend/app/(admin)/
  admin: [
    {
      title: "Workspace",
      items: [
        { label: "Overview", href: "/admin", icon: Home },
        { label: "Orders", href: "#orders", icon: ClipboardList },
        { label: "Assignments", href: "#assignments", icon: CircleCheck },
        { label: "Workers & CSR", href: "#workers", icon: Users },
        { label: "Redaction Approvals", href: "#redactions", icon: ShieldCheck },
        { label: "QA Analytics", href: "#qa", icon: BarChart3 },
      ],
    },
    {
      title: "Management",
      items: [
        { label: "Pricing & Rules", href: "#pricing", icon: Tag },
        { label: "Payroll & Margins", href: "#payroll", icon: Wallet },
        { label: "Payments & Invoices", href: "#payments", icon: CreditCard },
        { label: "Audit Logs", href: "#audit", icon: FileText },
        { label: "Notification Templates", href: "#notifications", icon: Bell },
      ],
    },
    system,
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
        { label: "Profile & Billing", href: "/client/profile", icon: UserRound },
      ],
    },
    system,
  ],
};
