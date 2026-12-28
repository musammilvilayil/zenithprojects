import { LinkTabs } from "@/components/common";
import { can } from "@/lib/permissions";

type Role = Parameters<typeof can>[0];

export function SettingsTabs({ active, role }: { active: string; role: Role }) {
  return (
    <LinkTabs
      label="Settings sections"
      active={active}
      items={[
        { key: "profile", label: "Your account", href: "/settings" },
        { key: "notifications", label: "Notifications", href: "/settings/notifications" },
        ...(can(role, "settings.manage")
          ? [
              { key: "business", label: "Business", href: "/settings/business" },
              { key: "profit", label: "Profit rules", href: "/settings/profit" },
            ]
          : []),
        ...(can(role, "users.manage") ? [{ key: "accounts", label: "Accounts", href: "/settings/accounts" }] : []),
        ...(can(role, "integrations.view") ? [{ key: "integrations", label: "Integrations", href: "/integrations" }] : []),
        { key: "audit", label: "Audit log", href: "/settings/audit" },
      ]}
    />
  );
}
