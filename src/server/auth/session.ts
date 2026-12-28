import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { can, type Permission, type RoleName } from "@/lib/permissions";
import { randomToken, sha256 } from "../crypto";
import { db } from "../db";
import { env } from "../env";
import { AppError } from "../errors";

export const SESSION_COOKIE = "zbm_session";
const SESSION_DAYS = 14;
const IDLE_REFRESH_MS = 15 * 60_000;

export interface SessionUser {
  id: string;
  sessionId: string;
  name: string;
  email: string;
  role: RoleName;
  partnerId: string | null;
  partnerName: string | null;
  mustChangePassword: boolean;
}

function cookieOptions(expires: Date) {
  return { httpOnly: true, secure: env.appUrl.startsWith("https://"), sameSite: "lax" as const, path: "/", expires };
}

export async function createSession(userId: string): Promise<void> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const userAgent = (await headers()).get("user-agent")?.slice(0, 250) ?? null;
  await db.session.create({ data: { tokenHash: sha256(token), userId, userAgent, expiresAt } });
  await db.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

/** Looks a raw session token up. The database only holds its hash. */
export async function findSession(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { include: { partner: true } } } });
  if (!session || session.expiresAt <= new Date() || !session.user.isActive) return null;
  if (Date.now() - session.lastSeenAt.getTime() > IDLE_REFRESH_MS) {
    await db.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  }
  const { user } = session;
  return {
    id: user.id,
    sessionId: session.id,
    name: user.name,
    email: user.email,
    role: user.role,
    partnerId: user.partnerId,
    partnerName: user.partner?.name ?? null,
    mustChangePassword: user.mustChangePassword,
  };
}

export const getUser = cache(async (): Promise<SessionUser | null> => findSession((await cookies()).get(SESSION_COOKIE)?.value));

/** For pages: sends people without a session to the sign-in page. */
export async function requireUser(permission?: Permission): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (permission && !can(user.role, permission)) redirect("/no-access");
  return user;
}

/** For actions and API routes: throws instead of redirecting. */
export async function authorize(permission: Permission): Promise<SessionUser> {
  const user = await getUser();
  if (!user) throw new AppError("Your session has ended. Sign in again.", "UNAUTHENTICATED");
  if (user.mustChangePassword) throw new AppError("Choose a new password before continuing.", "FORBIDDEN");
  if (!can(user.role, permission)) throw new AppError("Your account does not have access to this.", "FORBIDDEN");
  return user;
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

export async function clientIp(): Promise<string> {
  const list = await headers();
  return list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "local";
}

/** Route handlers have no built-in origin check (Server Actions do), so state-changing routes call this. */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") throw new AppError("Cross-site request blocked.", "FORBIDDEN");
  if (origin) {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (new URL(origin).host !== host) throw new AppError("Cross-site request blocked.", "FORBIDDEN");
  } else if (!site) {
    throw new AppError("Cross-site request blocked.", "FORBIDDEN");
  }
}
