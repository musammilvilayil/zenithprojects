"use server";

import { z } from "zod";
import { businessFormSchema, notificationPreferencesSchema, profileSchema, userSchema } from "@/lib/schemas/account";
import { profitRulesFormSchema } from "@/lib/schemas/finance";
import { action } from "@/server/action";
import { audit, changes } from "@/server/audit";
import { setPassword } from "@/server/auth/service";
import { randomToken } from "@/server/crypto";
import { db, transaction } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { readBusiness, readProfitRules, saveBusiness as writeBusiness, saveProfitRules as writeRules } from "@/server/settings";

export const saveProfile = action("crm.manage", profileSchema, ({ name, email, phone }, user) =>
  transaction(async (tx) => {
    if (email !== user.email && (await tx.user.findUnique({ where: { email } }))) throw new AppError("Check the highlighted fields.", "CONFLICT", { email: "Another account uses this email" });
    await tx.user.update({ where: { id: user.id }, data: { name, email } });
    if (user.partnerId) await tx.partner.update({ where: { id: user.partnerId }, data: { name, phone } });
    await audit(tx, { userId: user.id, action: "profile.updated", entity: "User", entityId: user.id, summary: `${name} updated their profile`, ...(changes({ name: user.name, email: user.email }, { name, email }) ?? {}) });
    return null;
  }),
);

export const saveBusiness = action("settings.manage", businessFormSchema, (input, user) =>
  transaction(async (tx) => {
    const before = await readBusiness(tx);
    const after = { ...before, name: input.name, phone: input.phone ?? "", email: input.email ?? "", website: input.website ?? "", address: input.address ?? "", deadlineWarningDays: input.deadlineWarningDays };
    await writeBusiness(tx, after);
    await audit(tx, { userId: user.id, action: "settings.business", entity: "Settings", entityId: "business", summary: "Updated business details", ...(changes(before, after) ?? {}) });
    return null;
  }),
);

/** New rules are defaults for new projects only. Existing projects keep the shares saved on them. */
export const saveProfitRules = action("settings.manage", profitRulesFormSchema, (input, user) =>
  transaction(async (tx) => {
    const before = await readProfitRules(tx);
    const after = { softwareShareBps: input.softwareShare, hardwareShareBps: input.hardwareShare, hardwareCostRule: input.hardwareCostRule, hardwareCostShareBps: input.hardwareCostShare, chargeOverheads: input.chargeOverheads };
    await writeRules(tx, after);
    await audit(tx, { userId: user.id, action: "settings.profitRules", entity: "Settings", entityId: "profitRules", summary: "Changed the default profit rules", ...(changes(before, after) ?? {}) });
    return null;
  }),
);

export const saveUser = action("users.manage", userSchema, ({ id, phone, ...data }, user) =>
  transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id } });
    if (!before) throw notFound("That account");
    if (id === user.id && (!data.isActive || data.role !== "OWNER")) throw new AppError("You cannot remove your own owner access. Ask the other owner to do it.", "FORBIDDEN");
    const owners = await tx.user.count({ where: { role: "OWNER", isActive: true, id: { not: id } } });
    if (!owners && (data.role !== "OWNER" || !data.isActive)) throw new AppError("At least one active owner is needed.", "INVALID");
    if (data.email !== before.email && (await tx.user.findUnique({ where: { email: data.email } }))) throw new AppError("Check the highlighted fields.", "CONFLICT", { email: "Another account uses this email" });
    await tx.user.update({ where: { id }, data });
    if (before.partnerId) await tx.partner.update({ where: { id: before.partnerId }, data: { name: data.name, phone } });
    if (!data.isActive) await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, { userId: user.id, action: "user.updated", entity: "User", entityId: id, summary: `Updated the account of ${data.name}`, ...(changes({ name: before.name, email: before.email, role: before.role, isActive: before.isActive }, data) ?? {}) });
    return null;
  }),
);

/** For when email is not set up: shown once to the owner, replaced by the other partner at the next sign-in. */
export const issueTemporaryPassword = action("users.manage", z.object({ id: z.string().min(1).max(60) }), async ({ id }, user) => {
  if (id === user.id) throw new AppError("Use Change password for your own account.", "INVALID");
  if (!(await db.user.findUnique({ where: { id }, select: { id: true } }))) throw notFound("That account");
  const password = randomToken(9);
  await setPassword(id, password, { mustChange: true, actorId: user.id });
  return { password };
});

export const saveNotificationPreferences = action("crm.manage", notificationPreferencesSchema, ({ preferences }, user) =>
  transaction(async (tx) => {
    for (const { type, inApp, email } of preferences) await tx.notificationPreference.upsert({ where: { userId_type: { userId: user.id, type } }, create: { userId: user.id, type, inApp, email }, update: { inApp, email } });
    return null;
  }),
);

export const markNotificationsRead = action("crm.manage", z.object({ id: z.string().max(60).nullish() }), async ({ id }, user) => {
  await db.notification.updateMany({ where: { userId: user.id, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
  return null;
});

export const signOutOthers = action("crm.manage", z.object({}), async (_, user) => {
  const { count } = await db.session.deleteMany({ where: { userId: user.id, id: { not: user.sessionId } } });
  return { count };
});
