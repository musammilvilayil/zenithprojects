/**
 * Browser tests against a production build, on their own database, port and file folder.
 *
 *   npm run test:e2e                      build, then test
 *   npm run test:e2e -- --no-build        use the build that is already there
 *   npm run test:e2e -- --serve           leave the test server running afterwards (Ctrl+C stops it)
 *   npm run test:e2e -- tests/e2e/x.ts    anything else is passed to Playwright
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { isolatedEnv, rebuild } from "../tests/support/databases";

const URL = "http://localhost:3101";
const FOLDER = path.resolve(".data/e2e");
const own = ["--no-build", "--serve"];
const args = process.argv.slice(2);
const forPlaywright = args.filter((arg) => !own.includes(arg));

const bin = (file: string) => path.resolve("node_modules", file);
const answers = () => fetch(`${URL}/api/health`).then((response) => response.ok, () => false);

if (await answers()) throw new Error(`Something is already running on ${URL}. Stop it first.`);

rmSync(FOLDER, { recursive: true, force: true });
mkdirSync(path.join(FOLDER, "files"), { recursive: true });

const database = await rebuild("zenith_manager_e2e");
// Passwords exist only for this run and only in the test database.
const accounts = {
  E2E_OWNER_EMAIL: "owner@e2e.test",
  E2E_OWNER_PASSWORD: randomBytes(18).toString("base64url"),
  E2E_PARTNER_EMAIL: "partner@e2e.test",
  E2E_PARTNER_PASSWORD: randomBytes(18).toString("base64url"),
};
const env: NodeJS.ProcessEnv = { ...process.env, ...isolatedEnv(database, path.join(FOLDER, "files")), NODE_ENV: "production" };

const seeded = spawnSync(process.execPath, [bin("tsx/dist/cli.mjs"), "--conditions=react-server", "prisma/seed.ts"], {
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    ...env,
    PARTNER1_NAME: "First Partner",
    PARTNER1_EMAIL: accounts.E2E_OWNER_EMAIL,
    PARTNER1_PASSWORD: accounts.E2E_OWNER_PASSWORD,
    PARTNER1_ROLE: "OWNER",
    PARTNER1_KEEP_PASSWORD: "true",
    PARTNER2_NAME: "Second Partner",
    PARTNER2_EMAIL: accounts.E2E_PARTNER_EMAIL,
    PARTNER2_PASSWORD: accounts.E2E_PARTNER_PASSWORD,
    PARTNER2_ROLE: "PARTNER",
    PARTNER2_KEEP_PASSWORD: "true",
  },
});
if (seeded.status !== 0) throw new Error("The test accounts could not be created.");

if (!args.includes("--no-build")) {
  const built = spawnSync(process.execPath, [bin("next/dist/bin/next"), "build"], { stdio: "inherit", env });
  if (built.status !== 0) process.exit(built.status ?? 1);
}

const server = spawn(process.execPath, [bin("next/dist/bin/next"), "start", "--port", "3101"], { stdio: ["ignore", "ignore", "inherit"], env });
const stop = () => server.exitCode === null && server.kill();
process.on("exit", stop);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(130));

const deadline = Date.now() + 60_000;
while (!(await answers())) {
  if (server.exitCode !== null || Date.now() > deadline) throw new Error("The test server did not start.");
  await new Promise((resolve) => setTimeout(resolve, 300));
}

const status = await new Promise<number>((resolve) => {
  const child = spawn(process.execPath, [bin("@playwright/test/cli.js"), "test", ...forPlaywright], { stdio: "inherit", env: { ...process.env, ...accounts } });
  child.on("exit", (code) => resolve(code ?? 1));
});

if (args.includes("--serve")) {
  console.log(`\nThe test server is still running on ${URL}. Press Ctrl+C to stop it.`);
  await new Promise((resolve) => server.on("exit", resolve));
}
process.exit(status);
