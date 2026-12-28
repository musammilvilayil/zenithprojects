import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { dateFilter, daysBetween, endOfMonth, formatDay, formatMonth, inRange, monthKey, monthsBetween, resolveRange, startOfMonth, toDay, today, type Day, type DayRange } from "@/lib/dates";
import {
  CLOSED_PROJECT_STATUSES,
  code,
  COMMISSION_STATUS,
  EXPENSE_CATEGORY,
  LEAD_STATUS,
  PAYMENT_METHOD,
  PAYMENT_TYPE,
  PROJECT_CATEGORY,
  PROJECT_STATUS,
  REFERRAL_SOURCE,
  WITHDRAWAL_KIND,
} from "@/lib/labels";
import { formatMoney, sum, toRupeeNumber, type Paise } from "@/lib/money";
import { REPORTS, type ReportKey } from "@/lib/reports";
import { db } from "../db";
import { describeRule } from "../finance/commission";
import { getBook } from "../finance/book";
import { commissionPosition, projectPosition, totalsAsOf, totalsForRange, type Book } from "../finance/engine";

/** Every figure comes from the finance engine, so a report can never disagree with the dashboard. */

export type CellType = "text" | "money" | "number" | "percent" | "date";
export type CellValue = string | number | bigint | null;

export interface ReportColumn {
  key: string;
  label: string;
  type: CellType;
  width?: number;
  /** Shown in the totals row. */
  total?: boolean;
}

export interface ReportRow {
  cells: Record<string, CellValue>;
  href?: string;
}

export interface ReportResult {
  key: ReportKey;
  title: string;
  description: string;
  range: DayRange;
  filters: string[];
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: Record<string, CellValue> | null;
  summary: { label: string; value: string }[];
  chart: { kind: "bar" | "line"; x: string; series: { key: string; label: string }[]; money: boolean } | null;
  note?: string;
}

export const reportParamsSchema = z.object({
  range: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  college: z.string().optional(),
  referral: z.string().optional(),
  category: z.string().optional(),
  status: z.string().optional(),
  partner: z.string().optional(),
});
export type ReportParams = z.infer<typeof reportParamsSchema>;

const projectSelect = {
  id: true,
  number: true,
  name: true,
  category: true,
  status: true,
  collegeId: true,
  referralId: true,
  confirmedOn: true,
  deadline: true,
  completedOn: true,
  agreedPaise: true,
  client: { select: { id: true, name: true } },
  college: { select: { id: true, name: true } },
  referral: { select: { id: true, name: true } },
  allocations: { select: { partnerId: true, assigned: true } },
} satisfies Prisma.ProjectSelect;
type ReportProject = Prisma.ProjectGetPayload<{ select: typeof projectSelect }>;

interface Context {
  range: DayRange;
  book: Book;
  projects: ReportProject[];
  ids: Set<string>;
  filtered: boolean;
  params: ReportParams;
}

const valid = (value: string | undefined, labels: Record<string, string>) => (value && value in labels ? value : undefined);

async function context(params: ReportParams, fallback: "year" | "all"): Promise<Context & { labels: string[] }> {
  const range = resolveRange(params, fallback);
  const category = valid(params.category, PROJECT_CATEGORY) as keyof typeof PROJECT_CATEGORY | undefined;
  const status = valid(params.status, PROJECT_STATUS) as keyof typeof PROJECT_STATUS | undefined;
  const where: Prisma.ProjectWhereInput = {
    ...(params.college ? { collegeId: params.college } : {}),
    ...(params.referral ? { referralId: params.referral } : {}),
    ...(category ? { category } : {}),
    ...(status ? { status } : {}),
    ...(params.partner ? { allocations: { some: { partnerId: params.partner, assigned: true } } } : {}),
  };
  const filtered = Object.keys(where).length > 0;
  const [book, projects, college, referral, partner] = await Promise.all([
    getBook(),
    db.project.findMany({ where, select: projectSelect, orderBy: { number: "asc" } }),
    params.college ? db.college.findUnique({ where: { id: params.college }, select: { name: true } }) : null,
    params.referral ? db.referral.findUnique({ where: { id: params.referral }, select: { name: true } }) : null,
    params.partner ? db.partner.findUnique({ where: { id: params.partner }, select: { name: true } }) : null,
  ]);
  const labels = [
    college && `College: ${college.name}`,
    referral && `Referral: ${referral.name}`,
    category && `Category: ${PROJECT_CATEGORY[category]}`,
    status && `Status: ${PROJECT_STATUS[status]}`,
    partner && `Partner: ${partner.name}`,
  ].filter((item): item is string => !!item);
  return { range, book, projects, ids: new Set(projects.map((project) => project.id)), filtered, params, labels };
}

type Built = Pick<ReportResult, "columns" | "rows" | "summary" | "chart"> & { note?: string; totals?: Record<string, CellValue> };
type Builder = (ctx: Context) => Promise<Built> | Built;

/** The months to list: the chosen range, or from the first record when the range is open. */
function monthList(ctx: Context): { key: string; from: Day; to: Day }[] {
  const days = [...ctx.book.payments, ...ctx.book.expenses].map((item) => item.day).concat([...ctx.book.projects.values()].map((project) => project.confirmedOn));
  const first = ctx.range.from ?? (days.length ? days.reduce((a, b) => (a < b ? a : b)) : today());
  const last = ctx.range.to ?? today();
  return monthsBetween(first, last > first ? last : first).slice(-120).map((key) => {
    const start = `${key}-01`;
    const end = endOfMonth(start);
    return { key, from: start > first ? start : first, to: end < last ? end : last };
  });
}

const scope = (ctx: Context) => (ctx.filtered ? { projectIds: ctx.ids } : {});
const projectRow = (project: ReportProject) => ({ project: `${code("project", project.number)} ${project.name}`, client: project.client.name });
const projectHref = (project: { id: string }) => `/projects/${project.id}`;
const money = (label: string, value: Paise) => ({ label, value: formatMoney(value) });
const ratio = (part: number, whole: number) => (whole ? part / whole : 0);

const BUILDERS: Record<ReportKey, Builder> = {
  "monthly-revenue": (ctx) => {
    const rows = monthList(ctx).map((month) => {
      const totals = totalsForRange(ctx.book, month, scope(ctx));
      return { cells: { month: formatMonth(month.key), agreed: totals.agreed, collected: totals.collected, expenses: totals.expenses, commission: totals.commissionPaid, profit: totals.projectProfit } };
    });
    return {
      columns: [
        { key: "month", label: "Month", type: "text" },
        { key: "agreed", label: "New agreed value", type: "money", total: true },
        { key: "collected", label: "Cash collected", type: "money", total: true },
        { key: "expenses", label: "Expenses", type: "money", total: true },
        { key: "commission", label: "Commission paid", type: "money", total: true },
        { key: "profit", label: "Project profit", type: "money", total: true },
      ],
      rows,
      summary: [],
      chart: { kind: "bar", x: "month", series: [{ key: "collected", label: "Cash collected" }, { key: "expenses", label: "Expenses" }], money: true },
      note: "Agreed value counts projects confirmed in the month. Project profit is cash collected less project expenses and approved commission; general expenses are not part of it.",
    };
  },
  "project-revenue": (ctx) => ({
    columns: [
      { key: "project", label: "Project", type: "text", width: 2.4 },
      { key: "client", label: "Client", type: "text", width: 1.4 },
      { key: "category", label: "Category", type: "text" },
      { key: "status", label: "Status", type: "text", width: 1.2 },
      { key: "agreed", label: "Agreed", type: "money", total: true },
      { key: "collected", label: "Collected", type: "money", total: true },
      { key: "outstanding", label: "Outstanding", type: "money", total: true },
    ],
    rows: ctx.projects
      .filter((project) => inRange(toDay(project.confirmedOn), ctx.range))
      .map((project) => {
        const position = projectPosition(ctx.book, project.id);
        return { href: projectHref(project), cells: { ...projectRow(project), category: PROJECT_CATEGORY[project.category], status: PROJECT_STATUS[project.status], agreed: project.agreedPaise, collected: position.costs.collected, outstanding: position.outstanding } };
      }),
    summary: [],
    chart: null,
    note: "Projects confirmed in the range, with everything collected so far.",
  }),
  "payment-collection": async (ctx) => {
    const payments = await db.payment.findMany({
      where: { projectId: { in: [...ctx.ids] }, paidOn: dateFilter(ctx.range) },
      orderBy: [{ paidOn: "desc" }, { number: "desc" }],
      select: { number: true, paidOn: true, amountPaise: true, method: true, type: true, label: true, reference: true, reversalOfId: true, project: { select: { id: true, number: true, name: true } }, client: { select: { name: true } } },
    });
    return {
      columns: [
        { key: "payment", label: "Payment", type: "text" },
        { key: "date", label: "Date", type: "date" },
        { key: "project", label: "Project", type: "text", width: 2.2 },
        { key: "client", label: "Client", type: "text", width: 1.4 },
        { key: "type", label: "Type", type: "text", width: 1.3 },
        { key: "method", label: "Method", type: "text" },
        { key: "reference", label: "Reference", type: "text", width: 1.2 },
        { key: "amount", label: "Amount", type: "money", total: true },
      ],
      rows: payments.map((item) => ({
        href: `/projects/${item.project.id}?tab=finance`,
        cells: {
          payment: code("payment", item.number),
          date: toDay(item.paidOn),
          project: `${code("project", item.project.number)} ${item.project.name}`,
          client: item.client.name,
          type: item.reversalOfId ? "Reversal" : (item.label ?? PAYMENT_TYPE[item.type]),
          method: PAYMENT_METHOD[item.method],
          reference: item.reference,
          amount: item.amountPaise,
        },
      })),
      summary: (["UPI", "CASH", "BANK_TRANSFER", "OTHER"] as const)
        .map((method) => ({ method, total: sum(payments.filter((item) => item.method === method).map((item) => item.amountPaise)) }))
        .filter((item) => item.total !== 0n)
        .map((item) => money(PAYMENT_METHOD[item.method], item.total)),
      chart: null,
    };
  },
  "outstanding-payments": async (ctx) => {
    const now = today();
    const installments = await db.paymentInstallment.findMany({ where: { projectId: { in: [...ctx.ids] }, dueOn: { not: null } }, orderBy: { dueOn: "asc" }, select: { projectId: true, dueOn: true, amountPaise: true } });
    const rows = ctx.projects
      .filter((project) => inRange(toDay(project.confirmedOn), ctx.range))
      .map((project) => ({ project, position: projectPosition(ctx.book, project.id) }))
      .filter((item) => item.position.outstanding > 0n)
      .map(({ project, position }) => {
        // Money received covers the earliest instalments first.
        let covered = position.costs.collected;
        const next = installments.filter((item) => item.projectId === project.id).find((item) => ((covered -= item.amountPaise), covered < 0n));
        const due = next?.dueOn ? toDay(next.dueOn) : project.deadline ? toDay(project.deadline) : null;
        return {
          href: `/projects/${project.id}?tab=finance`,
          cells: { ...projectRow(project), status: PROJECT_STATUS[project.status], due, overdue: due && due < now ? daysBetween(due, now) : null, agreed: project.agreedPaise, collected: position.costs.collected, outstanding: position.outstanding },
        };
      })
      .sort((a, b) => (b.cells.overdue ?? -1) - (a.cells.overdue ?? -1) || (a.cells.outstanding < b.cells.outstanding ? 1 : -1));
    return {
      columns: [
        { key: "project", label: "Project", type: "text", width: 2.3 },
        { key: "client", label: "Client", type: "text", width: 1.4 },
        { key: "status", label: "Status", type: "text", width: 1.2 },
        { key: "due", label: "Next due", type: "date" },
        { key: "overdue", label: "Days overdue", type: "number", width: 0.9 },
        { key: "agreed", label: "Agreed", type: "money", total: true },
        { key: "collected", label: "Collected", type: "money", total: true },
        { key: "outstanding", label: "Outstanding", type: "money", total: true },
      ],
      rows,
      summary: [{ label: "Overdue projects", value: String(rows.filter((row) => row.cells.overdue).length) }],
      chart: null,
      note: "The due date is the first unpaid instalment, or the project deadline when no instalments are planned.",
    };
  },
  "project-expenses": async (ctx) => {
    const expenses = await db.expense.findMany({
      where: { spentOn: dateFilter(ctx.range), ...(ctx.filtered ? { projectId: { in: [...ctx.ids] } } : {}) },
      orderBy: [{ spentOn: "desc" }, { number: "desc" }],
      select: { number: true, spentOn: true, amountPaise: true, category: true, description: true, method: true, reversalOfId: true, project: { select: { id: true, number: true, name: true } }, paidByPartner: { select: { name: true } } },
    });
    const byCategory = Object.entries(EXPENSE_CATEGORY)
      .map(([key, label]) => ({ label, total: sum(expenses.filter((item) => item.category === key).map((item) => item.amountPaise)) }))
      .filter((item) => item.total !== 0n)
      .sort((a, b) => (a.total < b.total ? 1 : -1));
    return {
      columns: [
        { key: "expense", label: "Expense", type: "text" },
        { key: "date", label: "Date", type: "date" },
        { key: "project", label: "Project", type: "text", width: 2 },
        { key: "category", label: "Category", type: "text", width: 1.2 },
        { key: "description", label: "Description", type: "text", width: 2 },
        { key: "paidBy", label: "Paid by", type: "text" },
        { key: "amount", label: "Amount", type: "money", total: true },
      ],
      rows: expenses.map((item) => ({
        href: item.project ? `/projects/${item.project.id}?tab=finance` : "/expenses",
        cells: {
          expense: code("expense", item.number),
          date: toDay(item.spentOn),
          project: item.project ? `${code("project", item.project.number)} ${item.project.name}` : "General business expense",
          category: EXPENSE_CATEGORY[item.category],
          description: item.reversalOfId ? `Reversal: ${item.description}` : item.description,
          paidBy: item.paidByPartner?.name ?? "Business",
          amount: item.amountPaise,
        },
      })),
      summary: byCategory.slice(0, 4).map((item) => money(item.label, item.total)),
      chart: null,
    };
  },
  "referral-commission": async (ctx) => {
    const commissions = await db.projectCommission.findMany({ where: { projectId: { in: [...ctx.ids] } }, include: { referral: { select: { name: true } } }, orderBy: { snapshotAt: "desc" } });
    const entries = new Map(ctx.book.commissions.map((item) => [item.id, item]));
    const projects = new Map(ctx.projects.map((project) => [project.id, project]));
    return {
      columns: [
        { key: "referral", label: "Referral person", type: "text", width: 1.4 },
        { key: "project", label: "Project", type: "text", width: 2 },
        { key: "rule", label: "Rule when confirmed", type: "text", width: 1.6 },
        { key: "status", label: "Status", type: "text" },
        { key: "earned", label: "Earned", type: "money", total: true },
        { key: "approved", label: "Approved", type: "money", total: true },
        { key: "paid", label: "Paid", type: "money", total: true },
        { key: "outstanding", label: "Outstanding", type: "money", total: true },
      ],
      rows: commissions
        .filter((item) => inRange(today(item.snapshotAt), ctx.range))
        .map((item) => {
          const project = projects.get(item.projectId)!;
          const position = commissionPosition(entries.get(item.id)!, project.agreedPaise, projectPosition(ctx.book, project.id).costs.collected);
          return {
            href: `/projects/${project.id}?tab=finance`,
            cells: { referral: item.referral.name, project: projectRow(project).project, rule: describeRule(item), status: COMMISSION_STATUS[item.status], earned: position.earned, approved: position.approved, paid: position.paid, outstanding: position.outstanding },
          };
        }),
      summary: [],
      chart: null,
      note: "The rule is the one saved when the project was confirmed. Later rate changes do not affect it.",
    };
  },
  "referral-performance": async (ctx) => {
    const referrals = await db.referral.findMany({
      where: ctx.params.referral ? { id: ctx.params.referral } : {},
      orderBy: { name: "asc" },
      select: { id: true, name: true, college: { select: { name: true } }, leads: { where: { mergedIntoId: null, enquiryDate: dateFilter(ctx.range) }, select: { id: true, status: true } } },
    });
    const rows = referrals
      .map((referral) => {
        const projects = ctx.projects.filter((project) => project.referralId === referral.id && inRange(toDay(project.confirmedOn), ctx.range) && project.status !== "CANCELLED");
        const positions = projects.map((project) => projectPosition(ctx.book, project.id));
        const commissions = ctx.book.commissions.filter((item) => item.referralId === referral.id && projects.some((project) => project.id === item.projectId));
        const commission = commissions.map((item) => commissionPosition(item, ctx.book.projects.get(item.projectId)!.agreed, projectPosition(ctx.book, item.projectId).costs.collected));
        return {
          href: `/referrals/${referral.id}`,
          cells: {
            referral: referral.name,
            college: referral.college?.name ?? null,
            leads: referral.leads.length,
            projects: projects.length,
            conversion: referral.leads.length ? ratio(referral.leads.filter((lead) => lead.status === "CONFIRMED").length, referral.leads.length) : null,
            agreed: sum(projects.map((project) => project.agreedPaise)),
            collected: sum(positions.map((item) => item.costs.collected)),
            commission: sum(commission.map((item) => item.earned)),
          },
        };
      })
      .filter((row) => row.cells.leads || row.cells.projects)
      .sort((a, b) => (a.cells.agreed < b.cells.agreed ? 1 : -1));
    return {
      columns: [
        { key: "referral", label: "Referral person", type: "text", width: 1.5 },
        { key: "college", label: "College", type: "text", width: 1.6 },
        { key: "leads", label: "Enquiries", type: "number", total: true },
        { key: "projects", label: "Projects", type: "number", total: true },
        { key: "conversion", label: "Conversion", type: "percent" },
        { key: "agreed", label: "Agreed value", type: "money", total: true },
        { key: "collected", label: "Collected", type: "money", total: true },
        { key: "commission", label: "Commission earned", type: "money", total: true },
      ],
      rows,
      summary: [],
      chart: rows.length ? { kind: "bar", x: "referral", series: [{ key: "agreed", label: "Agreed value" }], money: true } : null,
    };
  },
  "partner-earnings": (ctx) => {
    const projects = ctx.projects.map((project) => {
      const end = projectPosition(ctx.book, project.id, ctx.range.to);
      const start = ctx.range.from ? projectPosition(ctx.book, project.id, dayBefore(ctx.range.from)) : null;
      return { project, share: (partnerId: string) => (end.allocated.get(partnerId) ?? 0n) - (start?.allocated.get(partnerId) ?? 0n), profit: end.distributable - (start?.distributable ?? 0n) };
    });
    const [first, second] = ctx.book.partners;
    const rows = projects
      .filter((item) => item.profit !== 0n)
      .map((item) => ({ href: `/projects/${item.project.id}?tab=finance`, cells: { ...projectRow(item.project), profit: item.profit, p1: first ? item.share(first.id) : 0n, p2: second ? item.share(second.id) : 0n } }));
    const totals = totalsForRange(ctx.book, ctx.range, scope(ctx));
    return {
      columns: [
        { key: "project", label: "Project", type: "text", width: 2.4 },
        { key: "client", label: "Client", type: "text", width: 1.5 },
        { key: "profit", label: "Distributable profit", type: "money", total: true, width: 1.2 },
        { key: "p1", label: first?.name ?? "Partner 1", type: "money", total: true, width: 1.2 },
        { key: "p2", label: second?.name ?? "Partner 2", type: "money", total: true, width: 1.2 },
      ],
      rows,
      summary: totals.partners.flatMap((partner) => (partner.overheads ? [money(`${partner.name}: general expenses charged`, partner.overheads)] : [])),
      chart: null,
      note: "Only collected money counts. Approved commission and project expenses are already taken off.",
    };
  },
  "partner-withdrawals": async (ctx) => {
    const withdrawals = await db.partnerWithdrawal.findMany({
      where: { withdrawnOn: dateFilter(ctx.range), ...(ctx.params.partner ? { partnerId: ctx.params.partner } : {}) },
      orderBy: [{ withdrawnOn: "desc" }, { number: "desc" }],
      include: { partner: { select: { name: true } } },
    });
    const balances = totalsAsOf(ctx.book, ctx.range.to).partners.filter((partner) => !ctx.params.partner || partner.partnerId === ctx.params.partner);
    return {
      columns: [
        { key: "withdrawal", label: "Withdrawal", type: "text" },
        { key: "date", label: "Date", type: "date" },
        { key: "partner", label: "Partner", type: "text", width: 1.3 },
        { key: "kind", label: "Kind", type: "text", width: 1.5 },
        { key: "method", label: "Method", type: "text" },
        { key: "reference", label: "Reference", type: "text", width: 1.3 },
        { key: "amount", label: "Amount", type: "money", total: true },
      ],
      rows: withdrawals.map((item) => ({
        href: "/partners",
        cells: { withdrawal: code("withdrawal", item.number), date: toDay(item.withdrawnOn), partner: item.partner.name, kind: item.reversalOfId ? "Reversal" : WITHDRAWAL_KIND[item.kind], method: PAYMENT_METHOD[item.method], reference: item.reference, amount: item.amountPaise },
      })),
      summary: balances.map((partner) => money(`${partner.name}: still to withdraw`, partner.pending)),
      chart: null,
    };
  },
  "net-project-profit": (ctx) => ({
    columns: [
      { key: "project", label: "Project", type: "text", width: 2.2 },
      { key: "client", label: "Client", type: "text", width: 1.3 },
      { key: "collected", label: "Collected", type: "money", total: true },
      { key: "expenses", label: "Expenses", type: "money", total: true },
      { key: "commission", label: "Approved commission", type: "money", total: true, width: 1.1 },
      { key: "profit", label: "Net profit", type: "money", total: true },
      { key: "margin", label: "Margin", type: "percent", width: 0.8 },
    ],
    rows: ctx.projects
      .map((project) => {
        const end = projectPosition(ctx.book, project.id, ctx.range.to);
        const start = ctx.range.from ? projectPosition(ctx.book, project.id, dayBefore(ctx.range.from)) : null;
        const cost = (position: typeof end) => position.costs.hardwareCost + position.costs.otherExpense + position.costs.otherCost;
        const collected = end.costs.collected - (start?.costs.collected ?? 0n);
        const expenses = cost(end) - (start ? cost(start) : 0n);
        const commission = end.costs.commission - (start?.costs.commission ?? 0n);
        const profit = end.distributable - (start?.distributable ?? 0n);
        return { href: `/projects/${project.id}?tab=finance`, cells: { ...projectRow(project), collected, expenses, commission, profit, margin: collected > 0n ? toRupeeNumber(profit) / toRupeeNumber(collected) : null } };
      })
      .filter((row) => row.cells.collected || row.cells.expenses || row.cells.commission),
    summary: [],
    chart: null,
  }),
  "college-projects": async (ctx) => {
    const leads = await db.lead.groupBy({ by: ["collegeId"], where: { mergedIntoId: null, collegeId: { not: null }, enquiryDate: dateFilter(ctx.range) }, _count: true });
    const groups = new Map<string, ReportProject[]>();
    for (const project of ctx.projects) if (project.college && inRange(toDay(project.confirmedOn), ctx.range)) groups.set(project.college.id, [...(groups.get(project.college.id) ?? []), project]);
    const wanted = ctx.filtered ? new Set(groups.keys()) : new Set([...groups.keys(), ...leads.map((item) => item.collegeId!)]);
    const colleges = await db.college.findMany({ where: { id: { in: [...wanted] } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    const rows = colleges.map((college) => {
      const projects = (groups.get(college.id) ?? []).filter((project) => project.status !== "CANCELLED");
      return {
        href: `/colleges/${college.id}`,
        cells: {
          college: college.name,
          leads: leads.find((item) => item.collegeId === college.id)?._count ?? 0,
          projects: projects.length,
          active: projects.filter((project) => !(CLOSED_PROJECT_STATUSES as readonly string[]).includes(project.status)).length,
          completed: projects.filter((project) => project.status === "COMPLETED" || project.status === "DELIVERED").length,
          agreed: sum(projects.map((project) => project.agreedPaise)),
          collected: sum(projects.map((project) => projectPosition(ctx.book, project.id).costs.collected)),
        },
      };
    });
    return {
      columns: [
        { key: "college", label: "College", type: "text", width: 2.4 },
        { key: "leads", label: "Enquiries", type: "number", total: true },
        { key: "projects", label: "Projects", type: "number", total: true },
        { key: "active", label: "Active", type: "number", total: true },
        { key: "completed", label: "Completed", type: "number", total: true },
        { key: "agreed", label: "Agreed value", type: "money", total: true },
        { key: "collected", label: "Collected", type: "money", total: true },
      ],
      rows: rows.sort((a, b) => b.cells.projects - a.cells.projects || b.cells.leads - a.cells.leads),
      summary: [],
      chart: rows.length ? { kind: "bar", x: "college", series: [{ key: "projects", label: "Projects" }], money: false } : null,
    };
  },
  "lead-conversion": async (ctx) => {
    const leads = await db.lead.findMany({
      where: { mergedIntoId: null, enquiryDate: dateFilter(ctx.range), ...(ctx.params.college ? { collegeId: ctx.params.college } : {}), ...(ctx.params.referral ? { referralId: ctx.params.referral } : {}), ...(valid(ctx.params.category, PROJECT_CATEGORY) ? { category: ctx.params.category as "SOFTWARE" } : {}), ...(ctx.params.partner ? { assignedPartnerId: ctx.params.partner } : {}) },
      select: { status: true, referralSource: true },
    });
    const rows = Object.entries(REFERRAL_SOURCE)
      .map(([key, label]) => {
        const mine = leads.filter((lead) => lead.referralSource === key);
        const confirmed = mine.filter((lead) => lead.status === "CONFIRMED").length;
        const closed = mine.filter((lead) => lead.status === "LOST" || lead.status === "REJECTED").length;
        return { cells: { source: label, leads: mine.length, confirmed, lost: closed, open: mine.length - confirmed - closed, conversion: mine.length ? ratio(confirmed, mine.length) : null } };
      })
      .filter((row) => row.cells.leads)
      .sort((a, b) => b.cells.leads - a.cells.leads);
    const confirmed = leads.filter((lead) => lead.status === "CONFIRMED").length;
    const decided = leads.filter((lead) => ["CONFIRMED", "LOST", "REJECTED"].includes(lead.status)).length;
    return {
      columns: [
        { key: "source", label: "Source", type: "text", width: 1.8 },
        { key: "leads", label: "Enquiries", type: "number", total: true },
        { key: "confirmed", label: "Confirmed", type: "number", total: true },
        { key: "lost", label: "Lost or rejected", type: "number", total: true },
        { key: "open", label: "Still open", type: "number", total: true },
        { key: "conversion", label: "Conversion", type: "percent" },
      ],
      rows,
      totals: { conversion: leads.length ? ratio(confirmed, leads.length) : null },
      summary: [
        { label: "Conversion of all enquiries", value: leads.length ? `${Math.round(ratio(confirmed, leads.length) * 100)}%` : "—" },
        { label: "Conversion of decided enquiries", value: decided ? `${Math.round(ratio(confirmed, decided) * 100)}%` : "—" },
        ...(Object.entries(LEAD_STATUS).map(([key, label]) => ({ label, value: String(leads.filter((lead) => lead.status === key).length) })).filter((item) => item.value !== "0").slice(0, 6)),
      ],
      chart: rows.length ? { kind: "bar", x: "source", series: [{ key: "leads", label: "Enquiries" }, { key: "confirmed", label: "Confirmed" }], money: false } : null,
      note: "Conversion is confirmed enquiries divided by all enquiries received in the range.",
    };
  },
  "project-completion": (ctx) => {
    const rows = ctx.projects
      .filter((project) => project.completedOn && inRange(toDay(project.completedOn), ctx.range))
      .map((project) => {
        const done = toDay(project.completedOn!);
        return { href: projectHref(project), cells: { ...projectRow(project), category: PROJECT_CATEGORY[project.category], confirmed: toDay(project.confirmedOn), completed: done, days: daysBetween(toDay(project.confirmedOn), done), agreed: project.agreedPaise } };
      })
      .sort((a, b) => (a.cells.completed < b.cells.completed ? 1 : -1));
    const active = ctx.projects.filter((project) => !(CLOSED_PROJECT_STATUSES as readonly string[]).includes(project.status)).length;
    const days = rows.map((row) => row.cells.days);
    return {
      columns: [
        { key: "project", label: "Project", type: "text", width: 2.3 },
        { key: "client", label: "Client", type: "text", width: 1.3 },
        { key: "category", label: "Category", type: "text" },
        { key: "confirmed", label: "Confirmed", type: "date" },
        { key: "completed", label: "Completed", type: "date" },
        { key: "days", label: "Days taken", type: "number" },
        { key: "agreed", label: "Agreed value", type: "money", total: true },
      ],
      rows,
      summary: [
        { label: "Completed", value: String(rows.length) },
        { label: "Still active", value: String(active) },
        { label: "Average days", value: days.length ? String(Math.round(days.reduce((a, b) => a + b, 0) / days.length)) : "—" },
      ],
      chart: null,
    };
  },
  "deadline-performance": (ctx) => {
    const now = today();
    const rows = ctx.projects
      .filter((project) => project.deadline && project.status !== "CANCELLED" && inRange(toDay(project.deadline), ctx.range))
      .map((project) => {
        const deadline = toDay(project.deadline!);
        const done = project.completedOn ? toDay(project.completedOn) : null;
        const late = daysBetween(deadline, done ?? now);
        const result = done ? (late > 0 ? "Finished late" : "On time") : late > 0 ? "Overdue" : "Open";
        return { href: projectHref(project), cells: { ...projectRow(project), status: PROJECT_STATUS[project.status], deadline, completed: done, result, late: late > 0 ? late : null } };
      })
      .sort((a, b) => (a.cells.deadline < b.cells.deadline ? 1 : -1));
    const finished = rows.filter((row) => row.cells.completed);
    const onTime = finished.filter((row) => row.cells.result === "On time").length;
    return {
      columns: [
        { key: "project", label: "Project", type: "text", width: 2.3 },
        { key: "client", label: "Client", type: "text", width: 1.3 },
        { key: "status", label: "Status", type: "text", width: 1.2 },
        { key: "deadline", label: "Deadline", type: "date" },
        { key: "completed", label: "Completed", type: "date" },
        { key: "result", label: "Result", type: "text" },
        { key: "late", label: "Days late", type: "number" },
      ],
      rows,
      summary: [
        { label: "Finished on time", value: finished.length ? `${onTime} of ${finished.length}` : "—" },
        { label: "Overdue now", value: String(rows.filter((row) => row.cells.result === "Overdue").length) },
      ],
      chart: null,
    };
  },
};

function dayBefore(day: Day): Day {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return toDay(date);
}

export async function runReport(key: ReportKey, params: ReportParams): Promise<ReportResult> {
  const definition = REPORTS[key];
  const ctx = await context(params, definition.range);
  const built = await BUILDERS[key](ctx);
  let totals: Record<string, CellValue> | null = null;
  if (built.rows.length && built.columns.some((column) => column.total)) {
    totals = { ...built.totals };
    for (const column of built.columns.filter((item) => item.total)) {
      const values = built.rows.map((row) => row.cells[column.key]);
      totals[column.key] = column.type === "money" ? sum(values.map((value) => (typeof value === "bigint" ? value : 0n))) : values.reduce<number>((all, value) => all + (typeof value === "number" ? value : 0), 0);
    }
  }
  return { key, title: definition.title, description: definition.description, range: ctx.range, filters: ctx.labels, note: built.note, columns: built.columns, rows: built.rows, summary: built.summary, chart: built.chart, totals };
}

/** How a cell looks on screen, in the PDF and in CSV text columns. */
export function showCell(value: CellValue | undefined, type: CellType): string {
  if (value === null || value === undefined) return "—";
  if (type === "money") return formatMoney(value as bigint);
  if (type === "percent") return `${Math.round((value as number) * 1000) / 10}%`;
  if (type === "date") return formatDay(value as string);
  return String(value);
}

export { monthKey, startOfMonth };
