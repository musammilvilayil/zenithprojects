import "server-only";
import { audit } from "../audit";
import { hashPassword, randomToken, sha256, verifyPassword } from "../crypto";
import { db } from "../db";
import { env } from "../env";
import { AppError } from "../errors";
import { sendEmail } from "../integrations/email";
import { clear, enforce } from "../rate-limit";

// Verified against when the email is unknown, so both cases take the same time.
let decoy: Promise<string> | undefined;

export async function checkCredentials(email: string, password: string, ip: string): Promise<string> {
  await enforce(`login:ip:${ip}`, 30, 15 * 60, "Too many sign-in attempts.");
  await enforce(`login:email:${email}`, 8, 15 * 60, "Too many sign-in attempts for this account.");
  const user = await db.user.findUnique({ where: { email } });
  decoy ??= hashPassword(randomToken());
  const valid = await verifyPassword(password, user?.passwordHash ?? (await decoy));
  if (!user || !valid || !user.isActive) throw new AppError("The email or password is not correct.", "UNAUTHENTICATED");
  await clear(`login:email:${email}`);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(db, { userId: user.id, action: "auth.signed_in", entity: "User", entityId: user.id, summary: `${user.name} signed in` });
  return user.id;
}

/** Changes the password and signs every other device out. */
export async function setPassword(userId: string, password: string, options: { keepSessionId?: string; mustChange?: boolean; actorId?: string } = {}): Promise<void> {
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: options.mustChange ?? false } });
    await tx.session.deleteMany({ where: { userId, ...(options.keepSessionId ? { id: { not: options.keepSessionId } } : {}) } });
    await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await audit(tx, { userId: options.actorId ?? userId, action: "auth.password_changed", entity: "User", entityId: userId, summary: `Password changed for ${user.name}` });
  });
}

export async function changePassword(user: { id: string; sessionId: string }, current: string, next: string): Promise<void> {
  await enforce(`password:${user.id}`, 8, 15 * 60);
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(current, row.passwordHash))) throw new AppError("Check the highlighted fields.", "INVALID", { current: "This is not your current password" });
  if (current === next) throw new AppError("Check the highlighted fields.", "INVALID", { password: "Choose a password you have not used here" });
  await setPassword(user.id, next, { keepSessionId: user.sessionId });
}

/** Always answers the same way, so nobody can find out which emails have accounts. */
export async function requestReset(email: string, ip: string): Promise<void> {
  await enforce(`reset:ip:${ip}`, 10, 60 * 60);
  await enforce(`reset:email:${email}`, 4, 60 * 60);
  const user = await db.user.findUnique({ where: { email } });
  if (!user?.isActive) return;
  const token = randomToken();
  await db.passwordResetToken.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 60 * 60_000) } });
  await sendEmail({
    to: user.email,
    subject: "Reset your Zenith Business Manager password",
    text: `Hi ${user.name},\n\nOpen this link to choose a new password. It works once and expires in one hour.\n\n${env.appUrl}/reset-password?token=${token}\n\nIf you did not ask for this, you can ignore this email.`,
  });
}

export async function findReset(token: string) {
  const row = await db.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { id: true, isActive: true } } } });
  return row && !row.usedAt && row.expiresAt > new Date() && row.user.isActive ? row : null;
}

export async function completeReset(token: string, password: string, ip: string): Promise<void> {
  await enforce(`reset:use:${ip}`, 10, 60 * 60);
  const row = await findReset(token);
  if (!row) throw new AppError("This reset link has expired or was already used. Ask for a new one.", "INVALID");
  const claimed = await db.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!claimed.count) throw new AppError("This reset link was already used. Ask for a new one.", "INVALID");
  await setPassword(row.userId, password);
}
