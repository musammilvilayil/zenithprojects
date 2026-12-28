import "server-only";
import { db } from "./db";
import { AppError } from "./errors";

interface Row {
  count: number;
  expiresAt: Date;
}

/** Fixed-window counter kept in the database, so it holds across serverless instances. */
export async function hit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; retryAfter: number }> {
  const rows = await db.$queryRaw<Row[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart", "expiresAt")
    VALUES (${key}, 1, now(), now() + make_interval(secs => ${windowSeconds}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."expiresAt" <= now() THEN now() ELSE "RateLimit"."windowStart" END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= now() THEN now() + make_interval(secs => ${windowSeconds}) ELSE "RateLimit"."expiresAt" END
    RETURNING "count", "expiresAt"`;
  const row = rows[0]!;
  return { allowed: row.count <= limit, retryAfter: Math.max(1, Math.ceil((row.expiresAt.getTime() - Date.now()) / 1000)) };
}

export async function enforce(key: string, limit: number, windowSeconds: number, message = "Too many attempts."): Promise<void> {
  const result = await hit(key, limit, windowSeconds);
  if (!result.allowed) {
    const minutes = Math.ceil(result.retryAfter / 60);
    throw new AppError(`${message} Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`, "RATE_LIMITED");
  }
}

export async function clear(key: string): Promise<void> {
  await db.rateLimit.deleteMany({ where: { key } });
}
