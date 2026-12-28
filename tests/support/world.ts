import { vi } from "vitest";
import { login } from "@/actions/auth";
import type { ActionResult } from "@/lib/action-result";
import { today } from "@/lib/dates";
import { hashPassword } from "@/server/crypto";
import { db } from "@/server/db";
import { ensureDefaultTemplate } from "@/server/abstracts/template";
import { jar } from "./request";

export const PASSWORD = "correct horse battery";
let count = 0;
export const key = () => `test-key-${(count += 1)}-${Math.random().toString(36).slice(2)}`;

export interface World {
  partner1: string;
  partner2: string;
  owner: string;
  partner: string;
}

/** Two partners, their accounts and the default template: what the seed makes. */
export async function createWorld(): Promise<World> {
  const passwordHash = await hashPassword(PASSWORD);
  const [partner1, partner2] = [await db.partner.create({ data: { position: 1, name: "Partner One" } }), await db.partner.create({ data: { position: 2, name: "Partner Two" } })];
  const owner = await db.user.create({ data: { email: "one@test.local", name: "Partner One", role: "OWNER", partnerId: partner1.id, passwordHash } });
  const partner = await db.user.create({ data: { email: "two@test.local", name: "Partner Two", role: "PARTNER", partnerId: partner2.id, passwordHash } });
  await ensureDefaultTemplate(db);
  return { partner1: partner1.id, partner2: partner2.id, owner: owner.id, partner: partner.id };
}

/** Signs in through the real action and leaves the session cookie in the jar. */
export async function signIn(email = "one@test.local", password = PASSWORD): Promise<Map<string, string>> {
  jar.clear();
  const result = await login({ email, password });
  if (!result.ok) throw new Error(result.error);
  return new Map(jar);
}

export const signOut = () => jar.clear();

export function ok<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(`${result.code}: ${result.error} ${JSON.stringify(result.fields ?? {})}`);
  return result.data;
}

export function fails(result: ActionResult<unknown>): Extract<ActionResult<unknown>, { ok: false }> {
  if (result.ok) throw new Error("This should have been refused");
  return result;
}

export const leadInput = (changes: object = {}) => ({
  clientName: "Test Client",
  phone: "9400000001",
  whatsapp: "",
  email: "",
  college: "",
  department: "",
  course: "",
  academicYear: "",
  category: "SOFTWARE" as const,
  projectType: "BTECH" as const,
  requirements: "",
  budget: "",
  quoted: "",
  referralSource: "UNKNOWN" as const,
  referralId: "",
  clientId: "",
  enquiryDate: today(),
  assignedPartnerId: "",
  followUpDate: "",
  notes: "",
  status: "NEW" as const,
  ...changes,
});

export const projectInput = (changes: object = {}) => ({
  name: "Test project",
  description: "",
  category: "SOFTWARE" as const,
  projectType: "BTECH" as const,
  client: "new:Test Client",
  clientPhone: "",
  leadId: "",
  college: "",
  department: "",
  course: "",
  academicYear: "",
  quoted: "",
  agreed: "30000",
  referralSource: "UNKNOWN" as const,
  referralId: "",
  confirmedOn: today(),
  startDate: "",
  deadline: "",
  presentationDate: "",
  status: "CONFIRMED" as const,
  priority: "MEDIUM" as const,
  assignedPartnerIds: [] as string[],
  share1: "50",
  hardwareCostRule: "SHARED_LIKE_PROFIT" as const,
  hardwareShare1: "50",
  githubUrl: "",
  demoUrl: "",
  notes: "",
  commissionMode: "DEFAULT" as const,
  commissionType: "PERCENTAGE" as const,
  rate: "",
  fixed: "",
  basis: "AGREED_AMOUNT" as const,
  customBasis: "",
  ...changes,
});

export const referralInput = (changes: object = {}) => ({
  name: "Test Referrer",
  phone: "9400000099",
  email: "",
  college: "",
  type: "INDIVIDUAL" as const,
  status: "ACTIVE" as const,
  commissionType: "PERCENTAGE" as const,
  rate: "10",
  fixed: "",
  basis: "AGREED_AMOUNT" as const,
  notes: "",
  ...changes,
});

export const paymentInput = (projectId: string, amount: string, changes: object = {}) => ({ projectId, type: "ADVANCE" as const, label: "", amount, paidOn: today(), method: "UPI" as const, reference: "", notes: "", idempotencyKey: key(), ...changes });
export const expenseInput = (projectId: string, amount: string, changes: object = {}) => ({ projectId, category: "SOFTWARE" as const, description: "Test expense", amount, spentOn: today(), paidByPartnerId: "", method: "UPI" as const, reference: "", notes: "", idempotencyKey: key(), ...changes });
export const withdrawalInput = (partnerId: string, amount: string, changes: object = {}) => ({ partnerId, kind: "PROFIT" as const, amount, withdrawnOn: today(), method: "BANK_TRANSFER" as const, reference: "", notes: "", idempotencyKey: key(), ...changes });

export const freeze = (iso: string) => vi.useFakeTimers({ now: new Date(iso), toFake: ["Date"] });
