import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import { Client } from "pg";
import { isLocalUrl, startLocalDb } from "../../scripts/local-db";

/**
 * Tests never touch the business database. Every name made here ends in
 * _test, _e2e or _test_<worker>, and anything else is refused.
 */
const SAFE = /^zenith_manager_(test|e2e)(_\d+)?$/;

export function testUrl(name: string): string {
  if (!SAFE.test(name)) throw new Error(`Refusing to use "${name}" for tests`);
  const base = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || (existsSync(".env.local") ? parse(readFileSync(".env.local")).DATABASE_URL : undefined);
  if (!base) throw new Error("Set TEST_DATABASE_URL, or run `npm run setup` first.");
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url.toString();
}

async function admin(sql: string[], url = testUrl("zenith_manager_test")): Promise<void> {
  const target = new URL(url);
  target.pathname = "/postgres";
  const client = new Client({ connectionString: target.toString() });
  await client.connect();
  try {
    for (const statement of sql) await client.query(statement);
  } finally {
    await client.end();
  }
}

/** Empties the database and builds it again from the real migrations. */
export async function rebuild(name: string): Promise<string> {
  const url = testUrl(name);
  if (isLocalUrl(url)) await startLocalDb(url);
  await admin([`drop database if exists "${name}" with (force)`, `create database "${name}"`]);
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: "" } });
  return url;
}

export async function copyOf(template: string, name: string): Promise<string> {
  const url = testUrl(name);
  testUrl(template);
  await admin([`drop database if exists "${name}" with (force)`, `create database "${name}" template "${template}"`]);
  return url;
}

export async function drop(name: string): Promise<void> {
  testUrl(name);
  await admin([`drop database if exists "${name}" with (force)`]);
}

/** Nothing from .env.local but the database server reaches a test: no real key can be used by accident. */
export function isolatedEnv(url: string, storageDir: string): Record<string, string> {
  const names = existsSync(".env.example") ? Object.keys(parse(readFileSync(".env.example"))) : [];
  return {
    ...Object.fromEntries(names.map((name) => [name, ""])),
    DATABASE_URL: url,
    DATABASE_POOL_MAX: "5",
    APP_URL: "http://localhost:3101",
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    CRON_SECRET: "test-cron-secret",
    STORAGE_DRIVER: "local",
    STORAGE_DIR: storageDir,
  };
}
