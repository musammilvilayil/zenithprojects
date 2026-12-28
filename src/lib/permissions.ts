/** Who may do what. Checked on the server for every page, action and route; the UI only mirrors it. */
export type RoleName = "OWNER" | "PARTNER";

const BOTH: readonly RoleName[] = ["OWNER", "PARTNER"];
const OWNER_ONLY: readonly RoleName[] = ["OWNER"];

export const PERMISSIONS = {
  "crm.manage": BOTH,
  "projects.manage": BOTH,
  "finance.view": BOTH,
  "finance.record": BOTH,
  "finance.settle": BOTH,
  "documents.manage": BOTH,
  "abstracts.manage": BOTH,
  "reports.view": BOTH,
  "whatsapp.manage": BOTH,
  "integrations.view": BOTH,
  "integrations.sync": BOTH,
  "audit.view": BOTH,
  "integrations.manage": OWNER_ONLY,
  "settings.manage": OWNER_ONLY,
  "users.manage": OWNER_ONLY,
} as const satisfies Record<string, readonly RoleName[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: RoleName, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly RoleName[]).includes(role);
}
