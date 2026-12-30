import { BookOpenText, ChartNoAxesColumn, CheckSquare, FileText, FolderKanban, Inbox, LayoutDashboard, Settings, SquareKanban, Users, Wallet, type LucideIcon } from "lucide-react";

export interface Section {
  key: string;
  label: string;
  href: string;
}

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: "whatsapp";
  /** Pages reached through tabs inside this item. The menu keeps it marked while one of them is open. */
  sections?: Section[];
}

export const PEOPLE: Section[] = [
  { key: "clients", label: "Clients", href: "/clients" },
  { key: "colleges", label: "Colleges", href: "/colleges" },
  { key: "referrals", label: "Referrals", href: "/referrals" },
];

export const MONEY: Section[] = [
  { key: "overview", label: "Overview", href: "/finance" },
  { key: "payments", label: "Payments", href: "/finance/payments" },
  { key: "due", label: "To collect", href: "/finance/due" },
  { key: "expenses", label: "Expenses", href: "/expenses" },
  { key: "commissions", label: "Commissions", href: "/finance/commissions" },
  { key: "partners", label: "Partner accounts", href: "/partners" },
  { key: "ledger", label: "Ledger", href: "/finance/ledger" },
];

/** Groups are separated by a gap, without headings. */
export const NAV: NavItem[][] = [
  [{ href: "/", label: "Dashboard", icon: LayoutDashboard }],
  [
    { href: "/board", label: "Board", icon: SquareKanban },
    { href: "/enquiries", label: "Enquiries", icon: Inbox, badge: "whatsapp" },
    { href: "/projects", label: "Projects", icon: FolderKanban },
    { href: "/tasks", label: "Tasks", icon: CheckSquare },
  ],
  [
    { href: "/clients", label: "People", icon: Users, sections: PEOPLE },
    { href: "/finance", label: "Finance", icon: Wallet, sections: MONEY },
  ],
  [
    { href: "/abstracts", label: "Abstracts", icon: BookOpenText },
    { href: "/documents", label: "Documents", icon: FileText },
    { href: "/reports", label: "Reports", icon: ChartNoAxesColumn },
  ],
  [{ href: "/settings", label: "Settings", icon: Settings, sections: [{ key: "integrations", label: "Integrations", href: "/integrations" }] }],
];

/** Every page the search box can jump to, tabs included. */
export const PAGES = NAV.flat().flatMap((item) => [{ href: item.href, label: item.label, icon: item.icon }, ...(item.sections ?? []).filter((section) => section.label !== "Overview").map((section) => ({ href: section.href, label: section.label, icon: item.icon }))]);

const inside = (href: string, pathname: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

export const isActive = (item: NavItem, pathname: string) => inside(item.href, pathname) || !!item.sections?.some((section) => inside(section.href, pathname));
