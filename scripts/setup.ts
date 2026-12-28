/**
 * First-time local setup. Safe to run again: it never overwrites .env.local or existing accounts.
 *   npm run setup
 */
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "dotenv";
import { isLocalUrl, LOCAL_PORT, startLocalDb } from "./local-db";

const secret = (bytes = 32) => randomBytes(bytes).toString("base64url");

if (!existsSync(".env.local")) {
  const values: Record<string, string> = {
    DATABASE_URL: `postgresql://zenith:${secret(18)}@127.0.0.1:${LOCAL_PORT}/zenith_manager`,
    APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    CRON_SECRET: secret(),
    PARTNER1_PASSWORD: secret(12),
    PARTNER2_PASSWORD: secret(12),
  };
  const lines = readFileSync(".env.example", "utf8").split(/\r?\n/).map((line) => {
    const key = /^([A-Z0-9_]+)=/.exec(line)?.[1];
    return key && values[key] ? `${key}=${values[key]}` : line;
  });
  writeFileSync(".env.local", lines.join("\n"), { mode: 0o600 });
  console.log("Created .env.local with new local secrets.");
}

const env = parse(readFileSync(".env.local"));
if (isLocalUrl(env.DATABASE_URL)) await startLocalDb(env.DATABASE_URL!);

for (const command of ["npx prisma generate", "npx prisma migrate deploy", "npm run --silent db:seed"]) {
  execSync(command, { stdio: "inherit", env: { ...process.env, ...env } });
}

console.log("\nReady. Start the app with `npm run dev` and open http://localhost:3100");
console.log("First sign-in details are in .env.local (PARTNER1_* and PARTNER2_*). You will be asked to choose a new password.");
