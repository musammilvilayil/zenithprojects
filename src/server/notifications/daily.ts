import "server-only";
import { addDays, daysBetween, formatDay, fromDay, relativeDay, toDay, today } from "@/lib/dates";
import { CLOSED_PROJECT_STATUSES, code, NOTIFICATION_TYPE } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { db } from "../db";
import { removeAbandonedUploads } from "../documents/service";
import { env } from "../env";
import { logError } from "../errors";
import { getBook } from "../finance/book";
import { projectPosition } from "../finance/engine";
import { sendEmail } from "../integrations/email";
import { getIntegration, missingFields } from "../integrations/store";
import { readBusiness } from "../settings";
import { retryFailedEvents } from "../whatsapp/webhook";
import { notifyPartners } from "./notify";

/**
 * Looks for anything due and notifies once per item. Keys include the date that
 * matters, so running this ten times a day creates nothing extra.
 */
export async function checkDue(): Promise<number> {
  const now = today();
  const { deadlineWarningDays } = await readBusiness(db);
  const until = fromDay(addDays(now, deadlineWarningDays));
  const open = { archivedAt: null, status: { notIn: [...CLOSED_PROJECT_STATUSES] } };
  let created = 0;

  const followUps = await db.followUp.findMany({
    where: { doneAt: null, dueOn: { lte: fromDay(now) }, lead: { archivedAt: null, status: { notIn: ["CONFIRMED", "LOST", "REJECTED"] } } },
    select: { id: true, dueOn: true, note: true, partnerId: true, lead: { select: { id: true, clientName: true } } },
    take: 500,
  });
  for (const item of followUps) {
    created += await notifyPartners(db, { type: "FOLLOW_UP_DUE", title: `Follow up with ${item.lead.clientName}`, body: item.note ?? `Due ${formatDay(item.dueOn)}`, href: `/enquiries/${item.lead.id}`, dedupeKey: `followup:${item.id}:${toDay(item.dueOn)}` }, { partnerId: item.partnerId });
  }

  const projects = await db.project.findMany({ where: { ...open, deadline: { not: null, lte: until } }, select: { id: true, number: true, name: true, deadline: true }, take: 500 });
  for (const project of projects) {
    const deadline = toDay(project.deadline!);
    const late = deadline < now;
    created += await notifyPartners(db, {
      type: "PROJECT_DEADLINE",
      title: late ? `Deadline passed: ${project.name}` : `Deadline ${relativeDay(deadline, now).toLowerCase()}: ${project.name}`,
      body: `${code("project", project.number)}, due ${formatDay(deadline)}`,
      href: `/projects/${project.id}`,
      dedupeKey: `deadline:${project.id}:${deadline}:${late ? "late" : daysBetween(now, deadline) <= 1 ? "near" : "soon"}`,
    });
  }

  const tasks = await db.projectTask.findMany({
    where: { status: { not: "COMPLETED" }, dueDate: { lt: fromDay(now) }, OR: [{ projectId: null }, { project: open }] },
    select: { id: true, number: true, title: true, dueDate: true, assigneeId: true, projectId: true },
    take: 500,
  });
  for (const task of tasks) {
    created += await notifyPartners(
      db,
      { type: "TASK_OVERDUE", title: `Overdue task: ${task.title}`, body: `${code("task", task.number)}, due ${formatDay(task.dueDate)}`, href: `/tasks/${task.id}`, dedupeKey: `task:${task.id}:${toDay(task.dueDate!)}` },
      { partnerId: task.assigneeId },
    );
  }

  const planned = await db.paymentInstallment.findMany({ where: { dueOn: { lt: fromDay(now) }, project: { archivedAt: null, status: { not: "CANCELLED" } } }, orderBy: [{ dueOn: "asc" }, { position: "asc" }], include: { project: { select: { id: true, number: true, name: true } } }, take: 1000 });
  const book = planned.length ? await getBook() : null;
  for (const [projectId, items] of Map.groupBy(planned, (item) => item.projectId)) {
    const collected = projectPosition(book!, projectId).costs.collected;
    let expected = 0n;
    for (const item of items) {
      expected += item.amountPaise;
      if (expected <= collected) continue;
      created += await notifyPartners(db, {
        type: "PAYMENT_OVERDUE",
        title: `Payment overdue: ${item.project.name}`,
        body: `${formatMoney(expected - collected)} was due by ${formatDay(item.dueOn)}`,
        href: `/projects/${projectId}?tab=finance`,
        dedupeKey: `installment:${item.id}:${toDay(item.dueOn!)}`,
      });
    }
  }

  const commissions = await db.projectCommission.findMany({ where: { status: "PENDING", snapshotAt: { lt: new Date(Date.now() - 7 * 86_400_000) } }, include: { project: { select: { id: true, number: true, name: true } }, referral: { select: { name: true } } }, take: 200 });
  for (const item of commissions) {
    created += await notifyPartners(db, {
      type: "COMMISSION_PENDING",
      title: `Commission still waiting: ${item.referral.name}`,
      body: `${code("project", item.project.number)} ${item.project.name}`,
      href: `/projects/${item.project.id}?tab=finance`,
      dedupeKey: `commission-reminder:${item.id}:${now.slice(0, 7)}`,
    });
  }
  return created;
}

/** Runs the due checks at most every 15 minutes while someone is using the app, so nothing depends on cron alone. */
export async function checkDueIfStale(): Promise<void> {
  const cutoff = new Date(Date.now() - 15 * 60_000);
  // One winner: the update only matches when the last run is old.
  const claimed = await db.jobRun.updateMany({ where: { name: "due-checks", lastRunAt: { lt: cutoff } }, data: { lastRunAt: new Date() } });
  const first = claimed.count ? null : await db.jobRun.createMany({ data: { name: "due-checks", lastRunAt: new Date() }, skipDuplicates: true });
  if (!claimed.count && !first?.count) return;
  const created = await checkDue();
  await db.jobRun.update({ where: { name: "due-checks" }, data: { lastResult: `${created} new` } });
}

/** One summary email a day for each partner, covering only the types they switched on. */
async function emailDigests(): Promise<{ sent: number; skipped: string | null }> {
  if (missingFields("email", await getIntegration("email")).length) return { sent: 0, skipped: "Email is not set up" };
  const last = await db.jobRun.findUnique({ where: { name: "email-digest" } });
  const since = last?.lastRunAt ?? new Date(Date.now() - 86_400_000);
  const startedAt = new Date();
  const users = await db.user.findMany({ where: { isActive: true, notificationPreferences: { some: { email: true } } }, include: { notificationPreferences: { where: { email: true } } } });
  let sent = 0;
  for (const user of users) {
    const items = await db.notification.findMany({ where: { userId: user.id, createdAt: { gt: since }, type: { in: user.notificationPreferences.map((item) => item.type) } }, orderBy: { createdAt: "asc" }, take: 50 });
    if (!items.length) continue;
    const body = items.map((item) => `${NOTIFICATION_TYPE[item.type]}: ${item.title}${item.body ? `\n${item.body}` : ""}${item.href ? `\n${env.appUrl}${item.href}` : ""}`).join("\n\n");
    await sendEmail({ to: user.email, subject: `${items.length} ${items.length === 1 ? "update" : "updates"} from Zenith Business Manager`, text: `${body}\n\nChange what you receive: ${env.appUrl}/settings/notifications` });
    sent += 1;
  }
  await db.jobRun.upsert({ where: { name: "email-digest" }, create: { name: "email-digest", lastRunAt: startedAt, lastResult: `${sent} sent` }, update: { lastRunAt: startedAt, lastResult: `${sent} sent` } });
  return { sent, skipped: null };
}

/** The daily job. Each part is separate, so one failure does not stop the rest. */
export async function runDaily(): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  const part = async (name: string, work: () => Promise<unknown>) => {
    try {
      result[name] = await work();
    } catch (error) {
      logError(`daily.${name}`, error);
      result[name] = "failed";
    }
  };
  await part("notifications", checkDue);
  await part("webhooks", retryFailedEvents);
  await part("emails", emailDigests);
  await part("uploadsRemoved", removeAbandonedUploads);
  await part("cleanup", async () => {
    const now = new Date();
    const [sessions, limits, tokens, events, notifications] = await Promise.all([
      db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
      db.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } }),
      db.passwordResetToken.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } } }),
      db.webhookEvent.deleteMany({ where: { status: "PROCESSED", receivedAt: { lt: new Date(now.getTime() - 90 * 86_400_000) } } }),
      db.notification.deleteMany({ where: { readAt: { lt: new Date(now.getTime() - 90 * 86_400_000) } } }),
    ]);
    return { sessions: sessions.count, limits: limits.count, tokens: tokens.count, events: events.count, notifications: notifications.count };
  });
  await db.jobRun.upsert({ where: { name: "daily" }, create: { name: "daily", lastRunAt: new Date(), lastResult: JSON.stringify(result) }, update: { lastRunAt: new Date(), lastResult: JSON.stringify(result) } });
  return result;
}
