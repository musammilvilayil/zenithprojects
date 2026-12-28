/**
 * Creates what the app needs to start: the two partner accounts (from the
 * environment) and the default abstract template. It never creates business
 * records and never changes an account that already exists.
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

const { db } = await import("../src/server/db");
const { hashPassword } = await import("../src/server/crypto");
const { ensureDefaultTemplate } = await import("../src/server/abstracts/template");

for (const position of [1, 2]) {
  const read = (name: string) => process.env[`PARTNER${position}_${name}`]?.trim() ?? "";
  const name = read("NAME") || `Partner ${position}`;
  const email = read("EMAIL").toLowerCase();
  const password = read("PASSWORD");
  const role = read("ROLE") === "OWNER" || (position === 1 && read("ROLE") !== "PARTNER") ? "OWNER" : "PARTNER";

  const partner = await db.partner.upsert({ where: { position }, create: { position, name }, update: {} });
  if (await db.user.findUnique({ where: { partnerId: partner.id } })) {
    console.log(`Partner ${position}: account already exists, left as it is.`);
    continue;
  }
  if (!email || password.length < 10) {
    console.log(`Partner ${position}: no account created. Set PARTNER${position}_EMAIL and a PARTNER${position}_PASSWORD of at least 10 characters.`);
    process.exitCode = 1;
    continue;
  }
  await db.user.create({ data: { email, name, role, partnerId: partner.id, passwordHash: await hashPassword(password), mustChangePassword: read("KEEP_PASSWORD") !== "true" } });
  console.log(`Partner ${position}: account created for ${email} (${role}).`);
}

await ensureDefaultTemplate(db);
await db.$disconnect();
