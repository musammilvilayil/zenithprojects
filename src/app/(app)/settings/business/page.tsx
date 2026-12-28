import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/common";
import { BusinessForm, LogoControl } from "@/components/settings/forms";
import { SettingsTabs } from "@/components/settings/tabs";
import { requireUser } from "@/server/auth/session";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "Business details" };

export default async function BusinessPage() {
  const user = await requireUser("settings.manage");
  const business = await getBusiness();
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs active="business" role={user.role} />
      <div className="flex max-w-3xl flex-col gap-5">
        <Panel title="Logo">
          <LogoControl custom={!!business.logoKey} version={business.logoKey || "default"} />
        </Panel>
        <Panel title="Business details" description="Shown on reports and exports.">
          <BusinessForm defaults={{ name: business.name, phone: business.phone, email: business.email, website: business.website, address: business.address, deadlineWarningDays: String(business.deadlineWarningDays) }} />
        </Panel>
      </div>
    </>
  );
}
