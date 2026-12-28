import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, vi } from "vitest";
import { copyOf, isolatedEnv } from "./databases";
import { jar, later, requestHeaders } from "./request";

const storage = mkdtempSync(path.join(tmpdir(), "zenith-test-"));
const url = await copyOf("zenith_manager_test", `zenith_manager_test_${process.env.VITEST_POOL_ID ?? "1"}`);
Object.assign(process.env, isolatedEnv(url, storage));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => ({ get: (name: string) => requestHeaders.get(name.toLowerCase()) ?? null }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (work: () => unknown) => void later.push(work) }));

afterAll(async () => {
  const { db } = await import("@/server/db");
  await db.$disconnect();
  rmSync(storage, { recursive: true, force: true });
});
