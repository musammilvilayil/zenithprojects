/**
 * Runs a private PostgreSQL 17 server for local use, with no installer and no Docker.
 * Data lives in ~/.zenith-business-manager/pgdata, outside OneDrive, so cloud sync never touches database files.
 *
 *   npm run db:local start | stop | status
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { config } from "dotenv";
import { Client } from "pg";

config({ path: [".env.local", ".env"], quiet: true });

export const LOCAL_PORT = 54329;
const HOME = process.env.ZENITH_DB_HOME || path.join(homedir(), ".zenith-business-manager");
const DATA = path.join(HOME, "pgdata");
const LOG = path.join(HOME, "postgres.log");
export const LOCAL_DATABASES = ["zenith_manager", "zenith_manager_test", "zenith_manager_e2e"] as const;

export function isLocalUrl(url: string | undefined): boolean {
  return !!url && url.includes(`127.0.0.1:${LOCAL_PORT}`);
}

function binary(name: string): string {
  const platforms: Record<string, string> = { win32: "windows", darwin: "darwin", linux: "linux" };
  const pkg = `@embedded-postgres/${platforms[process.platform]}-${process.arch}`;
  const require = createRequire(path.join(process.cwd(), "package.json"));
  const entry = require.resolve(pkg);
  const root = entry.slice(0, entry.lastIndexOf(path.join("node_modules", ...pkg.split("/"))) + path.join("node_modules", ...pkg.split("/")).length);
  return path.join(root, "native", "bin", process.platform === "win32" ? `${name}.exe` : name);
}

function run(name: string, args: string[], quiet = false): number {
  const result = spawnSync(binary(name), args, { stdio: quiet ? "ignore" : ["ignore", "inherit", "inherit"], windowsHide: true });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

export function isRunning(): boolean {
  return existsSync(path.join(DATA, "PG_VERSION")) && run("pg_ctl", ["status", "-D", DATA], true) === 0;
}

export async function startLocalDb(url: string): Promise<void> {
  const password = decodeURIComponent(new URL(url).password);
  mkdirSync(HOME, { recursive: true });
  if (!existsSync(path.join(DATA, "PG_VERSION"))) {
    console.log(`Creating a local PostgreSQL data folder in ${DATA}`);
    const passwordFile = path.join(HOME, "init.tmp");
    writeFileSync(passwordFile, password, { mode: 0o600 });
    try {
      const status = run("initdb", ["-D", DATA, "-U", "zenith", "--auth=scram-sha-256", `--pwfile=${passwordFile}`, "--encoding=UTF8", "--locale=C"], true);
      if (status !== 0) throw new Error("initdb failed. On Windows, run this from a normal (not administrator) terminal.");
    } finally {
      rmSync(passwordFile, { force: true });
    }
  }
  if (!isRunning()) {
    // stdio must be fully detached on Windows, otherwise the caller waits for the server forever.
    const status = run("pg_ctl", ["start", "-D", DATA, "-l", LOG, "-w", "-t", "60", "-o", `-p ${LOCAL_PORT} -c listen_addresses=127.0.0.1`], true);
    if (status !== 0) throw new Error(`PostgreSQL did not start. See ${LOG}`);
  }
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    for (const name of LOCAL_DATABASES) {
      const found = await client.query("select 1 from pg_database where datname = $1", [name]);
      if (!found.rowCount) await client.query(`create database "${name}"`);
    }
  } finally {
    await client.end();
  }
  console.log(`PostgreSQL is running on 127.0.0.1:${LOCAL_PORT}`);
}

export function stopLocalDb(): void {
  if (!isRunning()) return console.log("PostgreSQL is not running.");
  run("pg_ctl", ["stop", "-D", DATA, "-m", "fast", "-w"], true);
  console.log("PostgreSQL stopped.");
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? "start";
  if (command === "stop") return stopLocalDb();
  if (command === "status") return console.log(isRunning() ? `Running on 127.0.0.1:${LOCAL_PORT}` : "Not running");
  const url = process.env.DATABASE_URL;
  if (!isLocalUrl(url)) throw new Error("DATABASE_URL in .env.local does not point at the local server. Run `npm run setup` first, or use your own PostgreSQL.");
  await startLocalDb(url!);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
