import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "./db";

export interface AuditEntry {
  userId: string | null;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  projectId?: string | null;
  before?: unknown;
  after?: unknown;
}

const HIDDEN = /password|secret|token|hash/i;

/** JSON-safe copy: bigint becomes text, secrets are dropped. */
export function toJson(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (key, item: unknown) => {
      if (key && HIDDEN.test(key)) return undefined;
      return typeof item === "bigint" ? item.toString() : item;
    }),
  ) as Prisma.InputJsonValue;
}

/** Only the fields that changed, as { before, after }. */
export function changes<T extends Record<string, unknown>>(before: T, after: Partial<T>): { before: Partial<T>; after: Partial<T> } | null {
  const left: Partial<T> = {};
  const right: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    const a = before[key];
    const b = after[key];
    if (b === undefined) continue;
    const same = a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b || (a ?? null) === (b ?? null);
    if (!same) {
      left[key] = a;
      right[key] = b;
    }
  }
  return Object.keys(right).length ? { before: left, after: right } : null;
}

export async function audit(client: Db, entry: AuditEntry): Promise<void> {
  await client.activityLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      summary: entry.summary,
      projectId: entry.projectId ?? null,
      before: toJson(entry.before),
      after: toJson(entry.after),
    },
  });
}
