import "server-only";
import { formatTimestamp, toDay } from "@/lib/dates";
import { code, COMMISSION_STATUS, EXPENSE_CATEGORY, LEAD_STATUS, PAYMENT_METHOD, PAYMENT_TYPE, PROJECT_CATEGORY, PROJECT_STATUS, REFERRAL_SOURCE, REFERRAL_STATUS, REFERRAL_TYPE } from "@/lib/labels";
import { toRupeeNumber } from "@/lib/money";
import { db } from "../db";
import { loadBook } from "../finance/book";
import { describeRule } from "../finance/commission";
import { commissionPosition, projectPosition } from "../finance/engine";
import type { SheetData } from "./sheets";

const money = (value: bigint | null) => (value === null ? "" : toRupeeNumber(value));
const date = (value: Date | null) => (value ? toDay(value) : "");

/** One sheet per record type. The first column is a permanent code, so a second sync updates rows and never repeats them. */
export async function buildSheets(): Promise<SheetData[]> {
  const [leads, referrals, projects, payments, expenses, commissions, book] = await Promise.all([
    db.lead.findMany({ where: { mergedIntoId: null }, orderBy: { number: "asc" }, include: { college: { select: { name: true } }, referral: { select: { name: true } } } }),
    db.referral.findMany({ orderBy: { number: "asc" }, include: { college: { select: { name: true } }, rules: { where: { endsAt: null }, take: 1 } } }),
    db.project.findMany({ orderBy: { number: "asc" }, include: { client: { select: { name: true } }, college: { select: { name: true } }, referral: { select: { name: true } } } }),
    db.payment.findMany({ orderBy: { number: "asc" }, include: { project: { select: { number: true, name: true } }, client: { select: { name: true } } } }),
    db.expense.findMany({ orderBy: { number: "asc" }, include: { project: { select: { number: true, name: true } }, paidByPartner: { select: { name: true } } } }),
    db.projectCommission.findMany({ orderBy: { createdAt: "asc" }, include: { project: { select: { number: true, name: true } }, referral: { select: { number: true, name: true } } } }),
    loadBook(db),
  ]);
  const entries = new Map(book.commissions.map((item) => [item.id, item]));
  return [
    {
      title: "Leads",
      header: ["Lead ID", "Client", "Phone", "WhatsApp", "Email", "College", "Category", "Budget", "Quoted", "Source", "Referral person", "Enquiry date", "Status", "Updated"],
      rows: leads.map((item) => [code("lead", item.number), item.clientName, item.phone ?? "", item.whatsapp ?? "", item.email ?? "", item.college?.name ?? "", item.category ? PROJECT_CATEGORY[item.category] : "", money(item.budgetPaise), money(item.quotedPaise), REFERRAL_SOURCE[item.referralSource], item.referral?.name ?? "", date(item.enquiryDate), LEAD_STATUS[item.status], formatTimestamp(item.updatedAt)]),
    },
    {
      title: "Referrals",
      header: ["Referral ID", "Name", "Phone", "Email", "College", "Type", "Status", "Current commission"],
      rows: referrals.map((item) => [code("referral", item.number), item.name, item.phone ?? "", item.email ?? "", item.college?.name ?? "", REFERRAL_TYPE[item.type], REFERRAL_STATUS[item.status], item.rules[0] ? describeRule(item.rules[0]) : ""]),
    },
    {
      title: "Projects",
      header: ["Project ID", "Project", "Client", "College", "Category", "Status", "Confirmed", "Deadline", "Referral person", "Agreed", "Collected", "Outstanding", "Net profit"],
      rows: projects.map((item) => {
        const position = projectPosition(book, item.id);
        return [code("project", item.number), item.name, item.client.name, item.college?.name ?? "", PROJECT_CATEGORY[item.category], PROJECT_STATUS[item.status], date(item.confirmedOn), date(item.deadline), item.referral?.name ?? "", money(item.agreedPaise), money(position.costs.collected), money(position.outstanding), money(position.distributable)];
      }),
    },
    {
      title: "Payments",
      header: ["Payment ID", "Project ID", "Project", "Client", "Type", "Amount", "Date", "Method", "Reference", "Reversal"],
      rows: payments.map((item) => [code("payment", item.number), code("project", item.project.number), item.project.name, item.client.name, item.label ?? PAYMENT_TYPE[item.type], money(item.amountPaise), date(item.paidOn), PAYMENT_METHOD[item.method], item.reference ?? "", item.reversalOfId ? "Yes" : ""]),
    },
    {
      title: "Expenses",
      header: ["Expense ID", "Project ID", "Project", "Category", "Description", "Amount", "Date", "Method", "Paid by", "Reversal"],
      rows: expenses.map((item) => [code("expense", item.number), item.project ? code("project", item.project.number) : "", item.project?.name ?? "General", EXPENSE_CATEGORY[item.category], item.description, money(item.amountPaise), date(item.spentOn), PAYMENT_METHOD[item.method], item.paidByPartner?.name ?? "Business", item.reversalOfId ? "Yes" : ""]),
    },
    {
      title: "Commissions",
      header: ["Commission ID", "Project ID", "Project", "Referral ID", "Referral person", "Rule", "Status", "Earned", "Approved", "Paid", "Outstanding"],
      rows: commissions.map((item) => {
        const position = commissionPosition(entries.get(item.id)!, book.projects.get(item.projectId)!.agreed, projectPosition(book, item.projectId).costs.collected);
        return [`${code("project", item.project.number)}/${code("referral", item.referral.number)}`, code("project", item.project.number), item.project.name, code("referral", item.referral.number), item.referral.name, describeRule(item), COMMISSION_STATUS[item.status], money(position.earned), money(position.approved), money(position.paid), money(position.outstanding)];
      }),
    },
  ];
}
