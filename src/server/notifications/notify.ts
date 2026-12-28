import "server-only";
import type { NotificationType } from "@/generated/prisma/client";
import type { Db } from "../db";

export interface NotificationInput {
  type: NotificationType;
  title: string;
  body?: string | null;
  href?: string | null;
  /** The same key never notifies the same person twice. */
  dedupeKey: string;
}

/** Creates the in-app notification for every active partner who wants this type. Returns how many were new. */
export async function notifyPartners(client: Db, input: NotificationInput, options: { partnerId?: string | null; exceptUserId?: string } = {}): Promise<number> {
  const users = await client.user.findMany({
    where: {
      isActive: true,
      ...(options.partnerId ? { partnerId: options.partnerId } : {}),
      ...(options.exceptUserId ? { id: { not: options.exceptUserId } } : {}),
    },
    select: { id: true, notificationPreferences: { where: { type: input.type }, select: { inApp: true, email: true } } },
  });
  const data = users
    .map((user) => ({ user, wants: user.notificationPreferences[0] ?? { inApp: true, email: false } }))
    .filter(({ wants }) => wants.inApp || wants.email)
    // Email only: the daily summary reads this table, so it is stored, but already marked as read.
    .map(({ user, wants }) => ({ userId: user.id, type: input.type, title: input.title, body: input.body ?? null, href: input.href ?? null, dedupeKey: input.dedupeKey, readAt: wants.inApp ? null : new Date() }));
  if (!data.length) return 0;
  return (await client.notification.createMany({ data, skipDuplicates: true })).count;
}
