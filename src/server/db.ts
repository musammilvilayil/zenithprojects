import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import { env } from "./env";

function create(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: env.databaseUrl, max: env.poolMax });
  return new PrismaClient({ adapter, transactionOptions: { maxWait: 10_000, timeout: 20_000 } });
}

const store = globalThis as unknown as { zenithDb?: PrismaClient };

/** Created on first use, so a build without a database still works. */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property) {
    store.zenithDb ??= create();
    const value = Reflect.get(store.zenithDb, property) as unknown;
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(store.zenithDb) : value;
  },
});

export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;

/** Like Promise.all for queries. A transaction holds one connection, so there they run one after another. */
export async function all<T extends readonly unknown[]>(client: Db, queries: readonly [...T]): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  type Results = { -readonly [K in keyof T]: Awaited<T[K]> };
  if (client === db) return Promise.all(queries) as Promise<Results>;
  const results: unknown[] = [];
  for (const query of queries) results.push(await query);
  return results as Results;
}

/** Runs a multi-step write atomically. Serializable, so two people recording at once cannot both pass the same check. */
export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(work, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt >= 4 || !isSerializationFailure(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt + Math.random() * 30));
    }
  }
}

function isSerializationFailure(error: unknown): boolean {
  const value = error as { code?: string; message?: string; cause?: { originalCode?: string } };
  return value?.code === "P2034" || value?.cause?.originalCode === "40001" || /could not serialize access|TransactionWriteConflict/i.test(value?.message ?? "");
}
