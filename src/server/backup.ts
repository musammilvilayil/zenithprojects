import "server-only";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { currentStorage, storageFor } from "./documents/storage";

interface Info {
  madeAt: string;
  migrations: string[];
  rows: Record<string, number>;
  files: number;
  missing: string[];
}

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
// Kept as text from start to finish. JSON.parse would round large amounts.
const READ = (table: string) => `select coalesce(json_agg(t order by t::text), '[]')::text as rows, count(*)::int as count from ${quote(table)} t`;

async function connected<T>(url: string, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function tablesOf(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>("select tablename as name from pg_tables where schemaname = 'public' and tablename <> '_prisma_migrations' order by 1");
  return rows.map((row) => row.name);
}

async function migrationsOf(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>('select migration_name as name from "_prisma_migrations" where finished_at is not null and rolled_back_at is null order by 1');
  return rows.map((row) => row.name);
}

const fileAt = (folder: string, key: string) => {
  const root = path.resolve(folder, "files");
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("A stored file has a name that is not allowed.");
  return full;
};

/** Copies every record and uploaded file into a new folder. It only reads, and all records are from the same moment. */
export async function backup(url: string, folder: string): Promise<Info> {
  if (existsSync(folder)) throw new Error(`${folder} is already there.`);
  const part = `${folder}.part`;
  await mkdir(path.join(part, "data"), { recursive: true });
  const info: Info = { madeAt: new Date().toISOString(), migrations: [], rows: {}, files: 0, missing: [] };

  const documents = await connected(url, async (client) => {
    await client.query("begin transaction isolation level repeatable read read only");
    info.migrations = await migrationsOf(client);
    for (const table of await tablesOf(client)) {
      const { rows, count } = (await client.query<{ rows: string; count: number }>(READ(table))).rows[0]!;
      await writeFile(path.join(part, "data", `${table}.json`), rows, { mode: 0o600 });
      info.rows[table] = count;
    }
    const found = await client.query<{ name: string; driver: string; key: string }>(`select name, "storageDriver" as driver, "storageKey" as key from "Document" where status = 'READY'`);
    await client.query("commit");
    return found.rows;
  });
  for (const { name, driver, key } of documents) {
    try {
      const bytes = await storageFor(driver).read(key);
      const target = fileAt(part, key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes, { mode: 0o600 });
      info.files += 1;
    } catch (error) {
      info.missing.push(`${name}: ${error instanceof Error ? error.message : "could not be read"}`);
    }
  }
  await writeFile(path.join(part, "info.json"), JSON.stringify(info, null, 2), { mode: 0o600 });
  await rename(part, folder);
  return info;
}

/** Puts a backup into a new database that has the same tables and no accounts yet. Everything goes in, or nothing does. */
export async function restore(url: string, folder: string): Promise<Info> {
  const info = JSON.parse(await readFile(path.join(folder, "info.json"), "utf8")) as Info;
  const storage = currentStorage();
  await connected(url, async (client) => {
    await client.query("begin");
    if ((await migrationsOf(client)).join() !== info.migrations.join()) throw new Error("This database has a different version of the tables. Run the migrations that belong to the backup first.");
    if ((await client.query('select 1 from "User" limit 1')).rowCount) throw new Error("This database is already in use. Restore into a new, empty one.");
    const tables = await tablesOf(client);
    // Links and the rules that protect money records are checked again as soon as this ends.
    await client.query("set local session_replication_role = replica");
    for (const table of tables) await client.query(`delete from ${quote(table)}`);
    for (const table of tables) {
      const rows = await readFile(path.join(folder, "data", `${table}.json`), "utf8");
      await client.query(`insert into ${quote(table)} select * from json_populate_recordset(null::${quote(table)}, $1::json)`, [rows]);
      const { count } = (await client.query<{ count: number }>(`select count(*)::int as count from ${quote(table)}`)).rows[0]!;
      if (count !== info.rows[table]) throw new Error(`${table} has ${count} records instead of ${info.rows[table]}.`);
    }
    // New records carry on after the highest number used.
    const counters = await client.query<{ table: string; column: string }>("select table_name as table, column_name as column from information_schema.columns where table_schema = 'public' and column_default like 'nextval(%'");
    for (const { table, column } of counters.rows) {
      await client.query(`select setval(pg_get_serial_sequence($1, $2), coalesce(max(${quote(column)}), 0) + 1, false) from ${quote(table)}`, [quote(table), column]);
    }
    const documents = await client.query<{ key: string; mimeType: string }>(`select "storageKey" as key, "mimeType" from "Document" where status = 'READY'`);
    for (const { key, mimeType } of documents.rows) {
      const source = fileAt(folder, key);
      if (existsSync(source)) await storage.write(key, new Uint8Array(await readFile(source)), mimeType);
    }
    await client.query('update "Document" set "storageDriver" = $1', [storage.name]);
    await client.query("commit");
  });
  return info;
}
