import "server-only";
import { addDays, dateFilter, endOfMonth, formatDay, formatMonth, fromDay, monthsBetween, relativeDay, startOfMonth, toDay, today, type DayRange } from "@/lib/dates";
import { CLOSED_PROJECT_STATUSES, DONE_PROJECT_STATUSES, OPEN_LEAD_STATUSES, PROJECT_STATUS } from "@/lib/labels";
import { formatMoney, sum, toRupeeNumber } from "@/lib/money";
import { db } from "./db";
import { getBook } from "./finance/book";
import { projectPosition, totalsAsOf, totalsForRange } from "./finance/engine";
import { getReceivables } from "./finance/receivables";
import { commissionPositions, commissionTotals } from "./finance/view";
import { getBusiness } from "./settings";

export interface Attention {
  key: string;
  tone: "danger" | "warning" | "info";
  title: string;
  detail: string;
  href: string;
  action: string;
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;
/** "Crop app, Library system and 3 more" */
const names = (items: string[], total = items.length) => `${items.slice(0, 2).join(", ")}${total > 2 ? ` and ${total - 2} more` : ""}`;

/** What needs a partner today, most pressing first. Nothing here depends on the date filter. */
export async function getAttention(): Promise<Attention[]> {
  const now = fromDay(today());
  const { deadlineWarningDays } = await getBusiness();
  const soon = fromDay(addDays(today(), deadlineWarningDays));
  const open = { archivedAt: null, status: { notIn: [...CLOSED_PROJECT_STATUSES] } };
  const followUp = { doneAt: null, dueOn: { lte: now }, lead: { archivedAt: null, mergedIntoId: null, status: { in: [...OPEN_LEAD_STATUSES] } } };
  const late = { status: { not: "COMPLETED" as const }, dueDate: { lt: now }, OR: [{ projectId: null }, { project: open }] };
  const [overdue, near, reviews, followUps, followUpCount, tasks, taskCount, receivables, book] = await Promise.all([
    db.project.findMany({ where: { ...open, deadline: { lt: now } }, orderBy: { deadline: "asc" }, select: { name: true } }),
    db.project.findMany({ where: { ...open, deadline: { gte: now, lte: soon } }, orderBy: { deadline: "asc" }, select: { name: true, deadline: true } }),
    db.whatsAppConversation.count({ where: { reviewStatus: "PENDING" } }),
    db.followUp.findMany({ where: followUp, orderBy: { dueOn: "asc" }, take: 2, select: { lead: { select: { clientName: true } } } }),
    db.followUp.count({ where: followUp }),
    db.projectTask.findMany({ where: late, orderBy: { dueDate: "asc" }, take: 2, select: { title: true } }),
    db.projectTask.count({ where: late }),
    getReceivables(),
    getBook(),
  ]);
  const owing = receivables.filter((item) => item.overdue > 0n);
  const positions = [...commissionPositions(book).values()];
  const commission = commissionTotals(positions);
  const payable = sum(positions.map((item) => item.payable));
  const items: (Attention | false)[] = [
    overdue.length > 0 && { key: "overdue", tone: "danger", title: `${count(overdue.length, "project is", "projects are")} past the deadline`, detail: names(overdue.map((item) => item.name)), href: "/projects?due=overdue", action: "Open projects" },
    owing.length > 0 && { key: "payments", tone: "danger", title: `${formatMoney(sum(owing.map((item) => item.overdue)))} of planned payments is late`, detail: names(owing.map((item) => item.client)), href: "/finance/due", action: "See who owes" },
    taskCount > 0 && { key: "tasks", tone: "danger", title: `${count(taskCount, "task is", "tasks are")} overdue`, detail: names(tasks.map((item) => item.title), taskCount), href: "/tasks", action: "Open tasks" },
    near.length > 0 && { key: "deadlines", tone: "warning", title: `${count(near.length, "project is", "projects are")} due within ${deadlineWarningDays} days`, detail: `${near[0]!.name}, ${relativeDay(toDay(near[0]!.deadline!)).toLowerCase()}`, href: "/projects?due=soon", action: "Open projects" },
    reviews > 0 && { key: "whatsapp", tone: "warning", title: `${count(reviews, "WhatsApp conversation needs", "WhatsApp conversations need")} a decision`, detail: "Make each one a lead, or reject it", href: "/enquiries/whatsapp", action: "Review" },
    followUpCount > 0 && { key: "followups", tone: "warning", title: `${count(followUpCount, "follow-up is", "follow-ups are")} due`, detail: names(followUps.map((item) => item.lead.clientName), followUpCount), href: "/enquiries?status=OPEN&due=yes", action: "Open enquiries" },
    commission.awaitingApproval > 0n && { key: "approve", tone: "info", title: `${formatMoney(commission.awaitingApproval)} of commission needs approval`, detail: "It is taken out of profit only once approved", href: "/finance/commissions", action: "Review" },
    payable > 0n && { key: "commission", tone: "info", title: `${formatMoney(payable)} of approved commission is unpaid`, detail: "Owed to referral partners", href: "/finance/commissions", action: "Open commissions" },
  ];
  return items.filter((item): item is Attention => !!item);
}

export async function getDashboard(range: DayRange) {
  const now = today();
  const { deadlineWarningDays } = await getBusiness();
  const open = { archivedAt: null, status: { notIn: [...CLOSED_PROJECT_STATUSES] } };
  const inRange = dateFilter(range);
  const leadWhere = { mergedIntoId: null, enquiryDate: inRange };
  const [book, leads, confirmed, completed, statuses, overdue, upcoming, deadlines, followUps, transactions, activity, referrals] = await Promise.all([
    getBook(),
    db.lead.groupBy({ by: ["status"], where: leadWhere, _count: true }),
    db.project.count({ where: { confirmedOn: inRange, status: { not: "CANCELLED" } } }),
    db.project.count({ where: { status: { in: [...DONE_PROJECT_STATUSES] }, completedOn: inRange ?? {} } }),
    db.project.groupBy({ by: ["status"], where: { archivedAt: null }, _count: true }),
    db.project.count({ where: { ...open, deadline: { lt: fromDay(now) } } }),
    db.project.count({ where: { ...open, deadline: { gte: fromDay(now), lte: fromDay(addDays(now, deadlineWarningDays)) } } }),
    db.project.findMany({ where: { ...open, deadline: { not: null } }, orderBy: [{ deadline: "asc" }, { number: "asc" }], take: 7, select: { id: true, name: true, status: true, priority: true, deadline: true, client: { select: { name: true } } } }),
    db.followUp.findMany({ where: { doneAt: null, lead: { archivedAt: null, mergedIntoId: null, status: { in: [...OPEN_LEAD_STATUSES] } } }, orderBy: { dueOn: "asc" }, take: 6, select: { id: true, dueOn: true, note: true, lead: { select: { id: true, clientName: true } } } }),
    db.financialTransaction.findMany({ orderBy: [{ occurredOn: "desc" }, { number: "desc" }], take: 6, select: { id: true, description: true, amountPaise: true, occurredOn: true, isReversal: true, project: { select: { id: true, name: true } } } }),
    db.activityLog.findMany({ orderBy: { createdAt: "desc" }, take: 7, select: { id: true, summary: true, createdAt: true, user: { select: { name: true } } } }),
    db.project.findMany({ where: { referralId: { not: null }, status: { not: "CANCELLED" }, confirmedOn: inRange }, select: { id: true, referral: { select: { id: true, name: true } } } }),
  ]);
  const totals = totalsForRange(book, range);
  const standing = totalsAsOf(book);

  // A trend needs a few points: a short range is shown at the end of its last six months.
  const last = range.to && range.to < now ? range.to : now;
  const days = [...book.payments, ...book.expenses].map((item) => item.day).sort();
  const start = range.from ?? days[0] ?? now;
  let months = monthsBetween(startOfMonth(start), last);
  if (months.length < 6) {
    let first = startOfMonth(last);
    for (let step = 0; step < 5; step += 1) first = startOfMonth(addDays(first, -1));
    months = monthsBetween(first, last);
  }
  const trend = months.slice(-24).map((key) => {
    const month = totalsForRange(book, { from: `${key}-01`, to: endOfMonth(`${key}-01`) });
    return { month: formatMonth(key), collected: toRupeeNumber(month.collected), expenses: toRupeeNumber(month.expenses) };
  });

  const total = leads.reduce((all, item) => all + item._count, 0);
  const byLead = (status: string) => leads.find((item) => item.status === status)?._count ?? 0;
  const people = new Map<string, { id: string; name: string; projects: number; agreed: bigint }>();
  for (const project of referrals) {
    const person = people.get(project.referral!.id) ?? { ...project.referral!, projects: 0, agreed: 0n };
    person.projects += 1;
    person.agreed += projectPosition(book, project.id).agreed;
    people.set(person.id, person);
  }
  return {
    totals,
    standing,
    outstandingNote: range.to && range.to < now ? `On ${formatDay(range.to)}` : "Now",
    enquiries: { total, fresh: byLead("NEW"), confirmed: byLead("CONFIRMED"), lost: byLead("LOST") + byLead("REJECTED") },
    projects: {
      confirmed,
      completed,
      overdue,
      upcoming,
      active: statuses.filter((item) => !(CLOSED_PROJECT_STATUSES as readonly string[]).includes(item.status)).reduce((all, item) => all + item._count, 0),
      statuses: (Object.keys(PROJECT_STATUS) as (keyof typeof PROJECT_STATUS)[]).map((status) => ({ status, label: PROJECT_STATUS[status], count: statuses.find((item) => item.status === status)?._count ?? 0 })).filter((item) => item.count),
    },
    warnDays: deadlineWarningDays,
    trend,
    referrals: [...people.values()].sort((a, b) => (b.agreed > a.agreed ? 1 : b.agreed < a.agreed ? -1 : 0)).slice(0, 5),
    deadlines,
    followUps,
    transactions,
    activity,
  };
}
