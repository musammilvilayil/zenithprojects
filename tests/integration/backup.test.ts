import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createLead } from "@/actions/crm";
import { recordPayment } from "@/actions/finance";
import { createProject } from "@/actions/projects";
import { backup, restore } from "@/server/backup";
import { db } from "@/server/db";
import { currentStorage } from "@/server/documents/storage";
import { copyOf, drop } from "../support/databases";
import { createWorld, leadInput, ok, paymentInput, projectInput, signIn } from "../support/world";

const COPY = "zenith_manager_test_15";
const KEY = "2026/12/backup-test.txt";
let folder: string;

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "zenith-backup-"));
  const world = await createWorld();
  await signIn();
  ok(await createLead(leadInput({ clientName: "Backup \"Lead\" മലയാളം", phone: "9447077771" })));
  const project = ok(await createProject(projectInput({ name: "Backup project" })));
  ok(await recordPayment(paymentInput(project.id, "1000")));
  await currentStorage().write(KEY, new TextEncoder().encode("the file"), "text/plain");
  await db.document.create({ data: { name: "Kept", originalName: "kept.txt", mimeType: "text/plain", sizeBytes: 8, storageDriver: "local", storageKey: KEY, status: "READY", uploadedById: world.owner } });
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
  await drop(COPY);
});

it("brings back every record and file, with the money rules still on", async () => {
  const first = path.join(folder, "first");
  const info = await backup(process.env.DATABASE_URL!, first);
  expect(info).toMatchObject({ files: 1, missing: [], rows: { Lead: 1, Project: 1, Payment: 1, User: 2 } });
  await expect(restore(process.env.DATABASE_URL!, first)).rejects.toThrow("already in use");

  await currentStorage().remove(KEY);
  const url = await copyOf("zenith_manager_test", COPY);
  await restore(url, first);
  expect(new TextDecoder().decode(await currentStorage().read(KEY))).toBe("the file");

  const second = path.join(folder, "second");
  await backup(url, second);
  const tables = await readdir(path.join(first, "data"));
  expect(tables.length).toBeGreaterThan(20);
  for (const table of tables) expect(await readFile(path.join(second, "data", table), "utf8"), table).toBe(await readFile(path.join(first, "data", table), "utf8"));

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await expect(client.query('delete from "Payment"')).rejects.toThrow();
    const { rows } = await client.query(`select nextval(pg_get_serial_sequence('"Lead"', 'number'))::int as next, (select max(number) from "Lead") as last`);
    expect(rows[0].next).toBe(rows[0].last + 1);
  } finally {
    await client.end();
  }
});
