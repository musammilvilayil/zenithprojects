import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/common";
import { NotificationForm } from "@/components/settings/forms";
import { SettingsTabs } from "@/components/settings/tabs";
import { keys, NOTIFICATION_TYPE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getIntegration, missingFields } from "@/server/integrations/store";

export const metadata: Metadata = { title: "Notification settings" };

export default async function NotificationSettingsPage() {
  const user = await requireUser();
  const [saved, email] = await Promise.all([db.notificationPreference.findMany({ where: { userId: user.id } }), getIntegration("email")]);
  const initial = keys(NOTIFICATION_TYPE).map((type) => {
    const row = saved.find((item) => item.type === type);
    return { type, inApp: row?.inApp ?? true, email: row?.email ?? false };
  });
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs active="notifications" role={user.role} />
      <Panel className="max-w-2xl" title="Notifications" description="These are your own choices. Emails arrive once a day as a summary.">
        <NotificationForm initial={initial} emailReady={!missingFields("email", email).length} />
      </Panel>
    </>
  );
}
