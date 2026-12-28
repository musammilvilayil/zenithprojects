import type { Metadata } from "next";
import { PageHeader, Panel, Tag } from "@/components/common";
import { EditAccount, TemporaryPassword } from "@/components/settings/forms";
import { SettingsTabs } from "@/components/settings/tabs";
import { formatTimestamp } from "@/lib/dates";
import { ROLE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const user = await requireUser("users.manage");
  const accounts = await db.user.findMany({ orderBy: [{ partner: { position: "asc" } }], select: { id: true, name: true, email: true, role: true, isActive: true, lastLoginAt: true, mustChangePassword: true, partner: { select: { phone: true } } } });
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs active="accounts" role={user.role} />
      <Panel className="max-w-3xl" title="Accounts" description="One for each partner.">
        <ul className="divide-y">
          {accounts.map((account) => (
            <li key={account.id} className="flex flex-wrap items-center gap-3 py-4 first:pt-0 last:pb-0">
              <div className="mr-auto min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {account.name} <Tag tone={account.role === "OWNER" ? "accent" : "neutral"}>{ROLE[account.role]}</Tag>
                  {!account.isActive && <Tag tone="danger">Cannot sign in</Tag>}
                </p>
                <p className="text-sm break-all text-muted-foreground">{account.email}</p>
                <p className="text-xs text-faint">
                  {account.lastLoginAt ? `Last signed in ${formatTimestamp(account.lastLoginAt)}` : "Has not signed in yet"}
                  {account.mustChangePassword && ", still on a temporary password"}
                </p>
              </div>
              <EditAccount account={{ id: account.id, name: account.name, email: account.email, phone: account.partner?.phone ?? "", role: account.role, isActive: account.isActive }} />
              {account.id !== user.id && <TemporaryPassword id={account.id} name={account.name} />}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
