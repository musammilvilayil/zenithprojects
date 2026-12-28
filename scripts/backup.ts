/**
 * Copies all records and uploaded files to ~/.zenith-business-manager/backups, outside OneDrive and this folder.
 *
 *   npm run backup                          this computer's app
 *   npm run backup -- --online              the live app, with the settings in ~/.zenith-business-manager/online.env
 *   npm run backup -- --restore <folder>    puts a backup into the new, empty database in DATABASE_URL
 *
 * A backup holds client details. Keep it private.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { config } from "dotenv";
import { isLocalUrl, startLocalDb } from "./local-db";

const HOME = path.join(homedir(), ".zenith-business-manager");
const args = process.argv.slice(2);
const online = args.includes("--online");
const from = args.includes("--restore") ? args[args.indexOf("--restore") + 1] : undefined;

async function main(): Promise<void> {
  if (args.includes("--restore") && (!from || online)) throw new Error("Use: npm run backup -- --restore <folder>, with DATABASE_URL set to the new database.");
  if (online) {
    const file = path.join(HOME, "online.env");
    if (!existsSync(file)) throw new Error(`${file} was not found. scripts/online-setup.ps1 makes it.`);
    config({ path: file, quiet: true, override: true });
  } else config({ path: [".env.local", ".env"], quiet: true });

  const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (online && isLocalUrl(url)) throw new Error("online.env points at this computer, not at the live database.");
  if (isLocalUrl(url)) await startLocalDb(url);

  const { backup, restore } = await import("../src/server/backup");
  if (from) {
    const info = await restore(url, path.resolve(from));
    return console.log(`Restored the backup of ${new Date(info.madeAt).toLocaleString("en-IN")}.`);
  }
  const now = new Date();
  const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "");
  const folder = path.join(HOME, "backups", `${online ? "online" : "local"}-${stamp}`);
  const info = await backup(url, folder);
  const count = (table: string) => info.rows[table] ?? 0;
  console.log(`Backup saved in ${folder}`);
  console.log(`${count("Project")} projects, ${count("Lead")} enquiries, ${count("Client")} clients, ${count("Payment")} payments, ${info.files} files`);
  if (info.missing.length) throw new Error(`These files could not be copied:\n${info.missing.join("\n")}`);
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
