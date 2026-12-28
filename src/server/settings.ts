import "server-only";
import { cache } from "react";
import { z } from "zod";
import { HARDWARE_CATEGORIES } from "@/lib/labels";
import { db, type Db } from "./db";

/** Partner 1's share in basis points; partner 2 always gets the rest, so shares cannot fail to add up. */
const profitRulesSchema = z.object({
  softwareShareBps: z.number().int().min(0).max(10_000).default(5000),
  hardwareShareBps: z.number().int().min(0).max(10_000).default(5000),
  hardwareCostRule: z.enum(["SHARED_LIKE_PROFIT", "SEPARATE_RATIO"]).default("SHARED_LIKE_PROFIT"),
  hardwareCostShareBps: z.number().int().min(0).max(10_000).default(5000),
  /** When true, general expenses reduce both partner balances in the software ratio. */
  chargeOverheads: z.boolean().default(false),
});
export type ProfitRules = z.infer<typeof profitRulesSchema>;

const businessSchema = z.object({
  name: z.string().default("Zenith Softworks"),
  phone: z.string().default(""),
  email: z.string().default(""),
  website: z.string().default(""),
  address: z.string().default(""),
  /** Storage key of an uploaded logo. Empty means the built-in Zenith logo. */
  logoKey: z.string().default(""),
  logoDriver: z.string().default(""),
  logoType: z.string().default(""),
  /** Days before a deadline when a project is flagged as due soon. */
  deadlineWarningDays: z.number().int().min(1).max(60).default(7),
});
export type BusinessProfile = z.infer<typeof businessSchema>;

async function read<T>(client: Db, key: string, schema: z.ZodType<T>): Promise<T> {
  const row = await client.appSetting.findUnique({ where: { key } });
  return schema.parse(row?.value ?? {});
}

async function write<T>(client: Db, key: string, value: T): Promise<void> {
  await client.appSetting.upsert({ where: { key }, create: { key, value: value as object }, update: { value: value as object } });
}

export const readProfitRules = (client: Db) => read(client, "profitRules", profitRulesSchema);
export const readBusiness = (client: Db) => read(client, "business", businessSchema);
export const getProfitRules = cache(() => readProfitRules(db));
export const getBusiness = cache(() => readBusiness(db));
export const saveProfitRules = (client: Db, value: ProfitRules) => write(client, "profitRules", profitRulesSchema.parse(value));
export const saveBusiness = (client: Db, value: BusinessProfile) => write(client, "business", businessSchema.parse(value));

/** Default rule for a new project: hardware and IoT projects have their own split. */
export function defaultShares(rules: ProfitRules, category: string): { shareBps: number; hardwareBps: number; hardwareCostRule: ProfitRules["hardwareCostRule"] } {
  const shareBps = HARDWARE_CATEGORIES.includes(category) ? rules.hardwareShareBps : rules.softwareShareBps;
  const separate = rules.hardwareCostRule === "SEPARATE_RATIO";
  return { shareBps, hardwareBps: separate ? rules.hardwareCostShareBps : shareBps, hardwareCostRule: rules.hardwareCostRule };
}
