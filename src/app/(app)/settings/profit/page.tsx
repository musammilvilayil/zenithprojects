import type { Metadata } from "next";
import { Notice, PageHeader, Panel } from "@/components/common";
import { ProfitRulesForm } from "@/components/settings/forms";
import { SettingsTabs } from "@/components/settings/tabs";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getProfitRules } from "@/server/settings";

export const metadata: Metadata = { title: "Profit rules" };

export default async function ProfitRulesPage() {
  const user = await requireUser("settings.manage");
  const [rules, partners] = await Promise.all([getProfitRules(), db.partner.findMany({ orderBy: { position: "asc" }, select: { name: true } })]);
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs active="profit" role={user.role} />
      <div className="flex max-w-3xl flex-col gap-5">
        <Notice title="These are the starting values for new projects">Projects that already exist keep their own split. Change one on its edit page, before its profit is settled.</Notice>
        <Panel title="How profit is worked out" description="Collected money, less project expenses, approved commission and other approved costs, is what the two of you share.">
          <ProfitRulesForm
            partners={[partners[0]?.name ?? "Partner 1", partners[1]?.name ?? "Partner 2"]}
            defaults={{ softwareShare: String(rules.softwareShareBps / 100), hardwareShare: String(rules.hardwareShareBps / 100), hardwareCostRule: rules.hardwareCostRule, hardwareCostShare: String(rules.hardwareCostShareBps / 100), chargeOverheads: rules.chargeOverheads }}
          />
        </Panel>
      </div>
    </>
  );
}
