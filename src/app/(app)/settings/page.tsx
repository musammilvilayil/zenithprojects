import type { Metadata } from "next";
import { ChangePasswordForm } from "@/components/auth-forms";
import { PageHeader, Panel } from "@/components/common";
import { ProfileForm, SignOutOthers } from "@/components/settings/forms";
import { SettingsTabs } from "@/components/settings/tabs";
import { formatTimestamp } from "@/lib/dates";
import { ROLE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Settings" };

/** "Chrome on Windows" is enough to recognise a device. */
function device(agent: string | null): string {
  if (!agent) return "Unknown device";
  const browser = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Browser";
  const system = /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "macOS" : /Linux/.test(agent) ? "Linux" : "";
  return system ? `${browser} on ${system}` : browser;
}

export default async function SettingsPage() {
  const user = await requireUser();
  const [partner, sessions] = await Promise.all([
    user.partnerId ? db.partner.findUnique({ where: { id: user.partnerId }, select: { phone: true } }) : null,
    db.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, select: { id: true, userAgent: true, lastSeenAt: true } }),
  ]);
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs active="profile" role={user.role} />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Your account" description={ROLE[user.role]}>
          <ProfileForm defaults={{ name: user.name, email: user.email, phone: partner?.phone ?? "" }} />
        </Panel>
        <div className="flex flex-col gap-5">
          <Panel title="Change password" description="Other devices are signed out when the password changes.">
            <ChangePasswordForm />
          </Panel>
          <Panel title="Signed-in devices" action={sessions.length > 1 && <SignOutOthers />}>
            <ul className="divide-y text-sm">
              {sessions.map((session) => (
                <li key={session.id} className="flex flex-wrap justify-between gap-x-4 py-2.5 first:pt-0 last:pb-0">
                  <span>{device(session.userAgent)}</span>
                  <span className="text-muted-foreground">{session.id === user.sessionId ? "This device" : `Last used ${formatTimestamp(session.lastSeenAt)}`}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
