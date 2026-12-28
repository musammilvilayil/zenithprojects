import { LinkTabs } from "@/components/common";
import { MONEY } from "@/components/shell/nav";

export const FinanceTabs = ({ active }: { active: string }) => <LinkTabs label="Finance sections" active={active} items={MONEY} />;
