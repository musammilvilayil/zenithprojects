import { LinkTabs } from "@/components/common";

const ITEMS = [
  { key: "overview", label: "Overview", href: "/finance" },
  { key: "payments", label: "Payments", href: "/finance/payments" },
  { key: "due", label: "To collect", href: "/finance/due" },
  { key: "commissions", label: "Commissions", href: "/finance/commissions" },
  { key: "ledger", label: "Ledger", href: "/finance/ledger" },
];

export const FinanceTabs = ({ active }: { active: string }) => <LinkTabs label="Finance sections" active={active} items={ITEMS} />;
