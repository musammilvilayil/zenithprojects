import {
  BookOpenText,
  Building2,
  ChartNoAxesColumn,
  CheckSquare,
  FileText,
  FolderKanban,
  Handshake,
  Inbox,
  LayoutDashboard,
  Plug,
  ReceiptText,
  Scale,
  Settings,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: "whatsapp";
}

export const NAV: { label: string | null; items: NavItem[] }[] = [
  { label: null, items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Work",
    items: [
      { href: "/enquiries", label: "Enquiries", icon: Inbox, badge: "whatsapp" },
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/tasks", label: "Tasks & Deadlines", icon: CheckSquare },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/clients", label: "Clients", icon: Users },
      { href: "/colleges", label: "Colleges", icon: Building2 },
      { href: "/referrals", label: "Referrals", icon: Handshake },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/finance", label: "Finance", icon: Wallet },
      { href: "/expenses", label: "Expenses", icon: ReceiptText },
      { href: "/partners", label: "Partner Accounts", icon: Scale },
    ],
  },
  {
    label: "Library",
    items: [
      { href: "/abstracts", label: "Abstract Manager", icon: BookOpenText },
      { href: "/documents", label: "Documents", icon: FileText },
      { href: "/reports", label: "Reports", icon: ChartNoAxesColumn },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/integrations", label: "Integrations", icon: Plug },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

export const isActive = (href: string, pathname: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
