/**
 * Sets a temporary password from the server, for when email is not set up.
 *   npm run user:password -- partner1@example.com
 * The new password is printed once and must be changed at the next sign-in.
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run user:password -- <email>");
  process.exit(1);
}
const { db } = await import("../src/server/db");
const { randomToken } = await import("../src/server/crypto");
const { setPassword } = await import("../src/server/auth/service");

const user = await db.user.findUnique({ where: { email } });
if (!user) {
  console.error("No account uses that email.");
  process.exit(1);
}
const password = randomToken(9);
await setPassword(user.id, password, { mustChange: true });
console.log(`Temporary password for ${user.name}: ${password}`);
await db.$disconnect();
