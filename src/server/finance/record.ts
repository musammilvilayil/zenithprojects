import "server-only";
import type { PaymentMethod, Prisma, TransactionType } from "@/generated/prisma/client";
import { fromDay, today, todayDate } from "@/lib/dates";
import { code, EXPENSE_CATEGORY, PAYMENT_TYPE, WITHDRAWAL_KIND } from "@/lib/labels";
import { formatMoney, splitByBps, type Paise } from "@/lib/money";
import type { CommissionPaymentInput, ExpenseInput, PaymentInput, WithdrawalInput } from "@/lib/schemas/finance";
import { audit } from "../audit";
import { transaction, type Tx } from "../db";
import { AppError, notFound } from "../errors";
import { notifyPartners } from "../notifications/notify";
import { readProfitRules } from "../settings";
import { loadBook } from "./book";
import { syncCommissionStatuses } from "./commission";
import { distributable, projectPosition, splitProfit, totalsAsOf } from "./engine";

/**
 * Every function here writes the source record, its ledger row and its audit
 * entry in one database transaction. Nothing is ever updated or deleted:
 * a correction is a second record with the opposite sign.
 */

export interface Recorded {
  id: string;
  number: number;
}

interface LedgerRow {
  type: TransactionType;
  amount: Paise;
  affectsCash?: boolean;
  occurredOn: Date;
  description: string;
  method: PaymentMethod;
  reference: string | null;
  links: Pick<
    Prisma.FinancialTransactionUncheckedCreateInput,
    "projectId" | "clientId" | "partnerId" | "referralId" | "paymentId" | "expenseId" | "commissionPaymentId" | "withdrawalId"
  >;
  reversesId?: string;
}

async function post(tx: Tx, userId: string, row: LedgerRow): Promise<void> {
  await tx.financialTransaction.create({
    data: {
      type: row.type,
      amountPaise: row.amount,
      affectsCash: row.affectsCash ?? true,
      occurredOn: row.occurredOn,
      description: row.description,
      method: row.method,
      reference: row.reference,
      isReversal: !!row.reversesId,
      reversesId: row.reversesId ?? null,
      userId,
      ...row.links,
    },
  });
}

/** The same UPI or bank reference twice is almost always the same money typed twice. */
async function assertNewReference(tx: Tx, type: TransactionType, reference: string | null, method: PaymentMethod): Promise<void> {
  if (!reference || method === "CASH") return;
  const match = await tx.financialTransaction.findFirst({
    where: { type, isReversal: false, reversedBy: null, reference: { equals: reference, mode: "insensitive" } },
    select: { number: true },
  });
  if (match) {
    throw new AppError(`${code("transaction", match.number)} already uses the reference “${reference}”.`, "CONFLICT", { reference: "This reference is already recorded" });
  }
}

/** Unusual but possible: stop once and ask the person to confirm. */
function confirm(unusual: boolean, confirmed: boolean, message: string): void {
  if (unusual && !confirmed) throw new AppError(message, "CONFIRM");
}

// ---------------------------------------------------------------- Client payments

export const recordPayment = (input: PaymentInput, userId: string): Promise<Recorded> => transaction((tx) => recordPaymentIn(tx, input, userId));

/** The same, as one part of a bigger save. */
export async function recordPaymentIn(tx: Tx, input: PaymentInput, userId: string): Promise<Recorded> {
  const repeat = await tx.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true, number: true } });
  if (repeat) return repeat;
  const project = await tx.project.findUnique({ where: { id: input.projectId }, include: { client: { select: { id: true, name: true } } } });
  if (!project) throw notFound("That project");
  const position = projectPosition(await loadBook(tx, [project.id]), project.id);
  const refund = input.type === "REFUND";
  await assertNewReference(tx, "PAYMENT", input.reference, input.method);
  if (refund && input.amount > position.costs.collected) {
    throw new AppError("A refund cannot be more than what was collected.", "INVALID", { amount: `Collected so far: ${formatMoney(position.costs.collected)}` });
  }
  confirm(
    !refund && input.amount > position.outstanding,
    input.confirmed,
    position.outstanding > 0n
      ? `Only ${formatMoney(position.outstanding)} is outstanding on this project. Record ${formatMoney(input.amount)} anyway?`
      : "This project has nothing outstanding. Record the payment anyway?",
  );
  const amount = refund ? -input.amount : input.amount;
  const twin = await tx.payment.findFirst({
    where: { projectId: project.id, amountPaise: amount, paidOn: fromDay(input.paidOn), reversal: null, reversalOfId: null },
    select: { number: true },
  });
  confirm(!!twin, input.confirmed, `${code("payment", twin?.number ?? 0)} already records ${formatMoney(input.amount)} on this project for the same day. Is this a second payment?`);
  const payment = await tx.payment.create({
    data: {
      projectId: project.id,
      clientId: project.clientId,
      amountPaise: amount,
      paidOn: fromDay(input.paidOn),
      method: input.method,
      reference: input.reference,
      type: input.type,
      label: input.label,
      notes: input.notes,
      idempotencyKey: input.idempotencyKey,
      userId,
    },
  });
  const label = input.label ?? PAYMENT_TYPE[input.type];
  await post(tx, userId, {
    type: "PAYMENT",
    amount,
    occurredOn: payment.paidOn,
    description: refund ? `Refund to ${project.client.name}` : `${label} from ${project.client.name}`,
    method: input.method,
    reference: input.reference,
    links: { paymentId: payment.id, projectId: project.id, clientId: project.clientId },
  });
  await syncCommissionStatuses(tx, project.id);
  await audit(tx, {
    userId,
    action: refund ? "payment.refunded" : "payment.recorded",
    entity: "Payment",
    entityId: payment.id,
    projectId: project.id,
    summary: `${refund ? "Refunded" : "Recorded"} ${formatMoney(input.amount)} (${label}) on ${code("project", project.number)} ${project.name}`,
    after: { amountPaise: amount, paidOn: input.paidOn, method: input.method, reference: input.reference },
  });
  if (!refund) {
    await notifyPartners(
      tx,
      { type: "PAYMENT_RECEIVED", title: `${formatMoney(input.amount)} received`, body: `${label} for ${project.name}`, href: `/projects/${project.id}?tab=finance`, dedupeKey: `payment:${payment.id}` },
      { exceptUserId: userId },
    );
  }
  return { id: payment.id, number: payment.number };
}

export interface ReversalInput {
  id: string;
  reason: string;
  idempotencyKey: string;
}

function assertReversible<T extends { reversalOfId: string | null; reversal: unknown }>(record: T | null, what: string): T {
  if (!record) throw notFound(`That ${what}`);
  if (record.reversalOfId) throw new AppError("This is already a reversal. Record the correct amount as a new entry.", "CONFLICT");
  if (record.reversal) throw new AppError(`This ${what} has already been reversed.`, "CONFLICT");
  return record;
}

export async function reversePayment(input: ReversalInput, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const payment = assertReversible(
      await tx.payment.findUnique({ where: { id: input.id }, include: { reversal: true, transaction: true, project: { select: { number: true } } } }),
      "payment",
    );
    const position = projectPosition(await loadBook(tx, [payment.projectId]), payment.projectId);
    if (position.costs.collected - payment.amountPaise < 0n) throw new AppError("Refunds on this project are larger than what would be left. Reverse the refund first.", "CONFLICT");
    const entry = await tx.payment.create({
      data: {
        projectId: payment.projectId,
        clientId: payment.clientId,
        amountPaise: -payment.amountPaise,
        paidOn: todayDate(),
        method: payment.method,
        reference: payment.reference,
        type: payment.type,
        label: payment.label,
        notes: input.reason,
        idempotencyKey: input.idempotencyKey,
        reversalOfId: payment.id,
        userId,
      },
    });
    await post(tx, userId, {
      type: "PAYMENT",
      amount: -payment.amountPaise,
      occurredOn: entry.paidOn,
      description: `Reversal of ${code("payment", payment.number)}: ${input.reason}`,
      method: payment.method,
      reference: payment.reference,
      links: { paymentId: entry.id, projectId: payment.projectId, clientId: payment.clientId },
      reversesId: payment.transaction!.id,
    });
    await syncCommissionStatuses(tx, payment.projectId);
    await audit(tx, {
      userId,
      action: "payment.reversed",
      entity: "Payment",
      entityId: payment.id,
      projectId: payment.projectId,
      summary: `Reversed ${code("payment", payment.number)} (${formatMoney(payment.amountPaise)}) on ${code("project", payment.project.number)}: ${input.reason}`,
      before: { amountPaise: payment.amountPaise },
      after: { reversedBy: code("payment", entry.number) },
    });
  });
}

// ---------------------------------------------------------------- Expenses

export async function recordExpense(input: ExpenseInput, userId: string): Promise<Recorded> {
  return transaction(async (tx) => {
    const repeat = await tx.expense.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true, number: true } });
    if (repeat) return repeat;
    const project = input.projectId ? await tx.project.findUnique({ where: { id: input.projectId }, select: { id: true, number: true, name: true, clientId: true } }) : null;
    if (input.projectId && !project) throw notFound("That project");
    const partner = input.paidByPartnerId ? await tx.partner.findUnique({ where: { id: input.paidByPartnerId } }) : null;
    if (input.paidByPartnerId && !partner) throw notFound("That partner");
    await assertNewReference(tx, "EXPENSE", input.reference, input.method);
    const twin = await tx.expense.findFirst({
      where: { projectId: project?.id ?? null, amountPaise: input.amount, spentOn: fromDay(input.spentOn), category: input.category, reversal: null, reversalOfId: null },
      select: { number: true },
    });
    confirm(!!twin, input.confirmed, `${code("expense", twin?.number ?? 0)} is the same amount, category and day. Is this a second expense?`);
    const expense = await tx.expense.create({
      data: {
        projectId: project?.id ?? null,
        category: input.category,
        description: input.description,
        amountPaise: input.amount,
        spentOn: fromDay(input.spentOn),
        method: input.method,
        reference: input.reference,
        notes: input.notes,
        paidByPartnerId: partner?.id ?? null,
        idempotencyKey: input.idempotencyKey,
        userId,
      },
    });
    if (!project) await chargeOverhead(tx, expense.id, input.amount);
    await post(tx, userId, {
      type: "EXPENSE",
      amount: -input.amount,
      affectsCash: !partner,
      occurredOn: expense.spentOn,
      description: `${EXPENSE_CATEGORY[input.category]}: ${input.description}${partner ? ` (paid by ${partner.name})` : ""}`,
      method: input.method,
      reference: input.reference,
      links: { expenseId: expense.id, projectId: project?.id ?? null, clientId: project?.clientId ?? null, partnerId: partner?.id ?? null },
    });
    await audit(tx, {
      userId,
      action: "expense.recorded",
      entity: "Expense",
      entityId: expense.id,
      projectId: project?.id,
      summary: `Recorded ${formatMoney(input.amount)} expense (${input.description})${project ? ` on ${code("project", project.number)} ${project.name}` : ""}`,
      after: { amountPaise: input.amount, category: input.category, spentOn: input.spentOn, paidBy: partner?.name ?? "Business" },
    });
    return { id: expense.id, number: expense.number };
  });
}

/** Only when the owner has chosen to charge general expenses to the partners. The split is stored, so later rule changes do not touch it. */
async function chargeOverhead(tx: Tx, expenseId: string, amount: Paise): Promise<void> {
  const rules = await readProfitRules(tx);
  if (!rules.chargeOverheads) return;
  const partners = await tx.partner.findMany({ orderBy: { position: "asc" }, select: { id: true } });
  if (partners.length !== 2) return;
  const parts = splitByBps(amount, [rules.softwareShareBps, 10_000 - rules.softwareShareBps]);
  await tx.expenseShare.createMany({ data: partners.map((partner, index) => ({ expenseId, partnerId: partner.id, amountPaise: parts[index]! })) });
}

export async function reverseExpense(input: ReversalInput, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const expense = assertReversible(
      await tx.expense.findUnique({ where: { id: input.id }, include: { reversal: true, transaction: true, shares: true, project: { select: { clientId: true } } } }),
      "expense",
    );
    if (expense.paidByPartnerId) {
      const balance = totalsAsOf(await loadBook(tx)).partners.find((item) => item.partnerId === expense.paidByPartnerId)!;
      if (balance.reimbursementDue < expense.amountPaise) {
        throw new AppError("The partner was already reimbursed for this expense. Reverse the reimbursement first.", "CONFLICT");
      }
    }
    const entry = await tx.expense.create({
      data: {
        projectId: expense.projectId,
        category: expense.category,
        description: expense.description,
        amountPaise: -expense.amountPaise,
        spentOn: todayDate(),
        method: expense.method,
        reference: expense.reference,
        notes: input.reason,
        paidByPartnerId: expense.paidByPartnerId,
        idempotencyKey: input.idempotencyKey,
        reversalOfId: expense.id,
        userId,
      },
    });
    if (expense.shares.length) {
      await tx.expenseShare.createMany({ data: expense.shares.map((share) => ({ expenseId: entry.id, partnerId: share.partnerId, amountPaise: -share.amountPaise })) });
    }
    await post(tx, userId, {
      type: "EXPENSE",
      amount: expense.amountPaise,
      affectsCash: !expense.paidByPartnerId,
      occurredOn: entry.spentOn,
      description: `Reversal of ${code("expense", expense.number)}: ${input.reason}`,
      method: expense.method,
      reference: expense.reference,
      links: { expenseId: entry.id, projectId: expense.projectId, clientId: expense.project?.clientId ?? null, partnerId: expense.paidByPartnerId },
      reversesId: expense.transaction!.id,
    });
    await audit(tx, {
      userId,
      action: "expense.reversed",
      entity: "Expense",
      entityId: expense.id,
      projectId: expense.projectId,
      summary: `Reversed ${code("expense", expense.number)} (${formatMoney(expense.amountPaise)}): ${input.reason}`,
      before: { amountPaise: expense.amountPaise },
      after: { reversedBy: code("expense", entry.number) },
    });
  });
}

// ---------------------------------------------------------------- Commission payments

export async function payCommission(input: CommissionPaymentInput, userId: string): Promise<Recorded> {
  return transaction(async (tx) => {
    const repeat = await tx.commissionPayment.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true, number: true } });
    if (repeat) return repeat;
    const commission = await tx.projectCommission.findUnique({ where: { id: input.commissionId }, include: { referral: true, project: { select: { number: true } } } });
    if (!commission) throw notFound("That commission");
    if (commission.status === "CANCELLED") throw new AppError("This commission was cancelled.", "CONFLICT");
    const position = (await syncCommissionStatuses(tx, commission.projectId)).get(commission.id)!;
    if (position.approved <= 0n) throw new AppError("Approve this commission before paying it.", "CONFLICT");
    if (input.amount > position.payable) {
      throw new AppError("That is more than the approved balance.", "INVALID", { amount: `Approved and unpaid: ${formatMoney(position.payable)}` });
    }
    await assertNewReference(tx, "COMMISSION_PAYMENT", input.reference, input.method);
    const payment = await tx.commissionPayment.create({
      data: {
        commissionId: commission.id,
        amountPaise: input.amount,
        paidOn: fromDay(input.paidOn),
        method: input.method,
        reference: input.reference,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        userId,
      },
    });
    await post(tx, userId, {
      type: "COMMISSION_PAYMENT",
      amount: -input.amount,
      occurredOn: payment.paidOn,
      description: `Referral commission to ${commission.referral.name}`,
      method: input.method,
      reference: input.reference,
      links: { commissionPaymentId: payment.id, projectId: commission.projectId, referralId: commission.referralId },
    });
    await syncCommissionStatuses(tx, commission.projectId);
    await audit(tx, {
      userId,
      action: "commission.paid",
      entity: "ProjectCommission",
      entityId: commission.id,
      projectId: commission.projectId,
      summary: `Paid ${formatMoney(input.amount)} commission to ${commission.referral.name} for ${code("project", commission.project.number)}`,
      after: { amountPaise: input.amount, method: input.method, reference: input.reference },
    });
    return { id: payment.id, number: payment.number };
  });
}

export async function reverseCommissionPayment(input: ReversalInput, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const payment = assertReversible(
      await tx.commissionPayment.findUnique({
        where: { id: input.id },
        include: { reversal: true, transaction: true, commission: { include: { referral: { select: { name: true } } } } },
      }),
      "commission payment",
    );
    const { commission } = payment;
    if (commission.status === "CANCELLED") throw new AppError("The commission was cancelled at the paid amount, so its payments can no longer be reversed.", "CONFLICT");
    const entry = await tx.commissionPayment.create({
      data: {
        commissionId: payment.commissionId,
        amountPaise: -payment.amountPaise,
        paidOn: todayDate(),
        method: payment.method,
        reference: payment.reference,
        notes: input.reason,
        idempotencyKey: input.idempotencyKey,
        reversalOfId: payment.id,
        userId,
      },
    });
    await post(tx, userId, {
      type: "COMMISSION_PAYMENT",
      amount: payment.amountPaise,
      occurredOn: entry.paidOn,
      description: `Reversal of ${code("commissionPayment", payment.number)}: ${input.reason}`,
      method: payment.method,
      reference: payment.reference,
      links: { commissionPaymentId: entry.id, projectId: commission.projectId, referralId: commission.referralId },
      reversesId: payment.transaction!.id,
    });
    await syncCommissionStatuses(tx, commission.projectId);
    await audit(tx, {
      userId,
      action: "commission.payment_reversed",
      entity: "ProjectCommission",
      entityId: commission.id,
      projectId: commission.projectId,
      summary: `Reversed ${code("commissionPayment", payment.number)} to ${commission.referral.name}: ${input.reason}`,
      before: { amountPaise: payment.amountPaise },
    });
  });
}

// ---------------------------------------------------------------- Partner withdrawals

export async function recordWithdrawal(input: WithdrawalInput, userId: string): Promise<Recorded> {
  return transaction(async (tx) => {
    const repeat = await tx.partnerWithdrawal.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true, number: true } });
    if (repeat) return repeat;
    const partner = await tx.partner.findUnique({ where: { id: input.partnerId } });
    if (!partner) throw notFound("That partner");
    await assertNewReference(tx, "PARTNER_WITHDRAWAL", input.reference, input.method);
    const balance = totalsAsOf(await loadBook(tx)).partners.find((item) => item.partnerId === partner.id)!;
    if (input.kind === "REIMBURSEMENT" && input.amount > balance.reimbursementDue) {
      throw new AppError("That is more than this partner is owed for expenses.", "INVALID", { amount: `Owed: ${formatMoney(balance.reimbursementDue)}` });
    }
    confirm(
      input.kind === "PROFIT" && input.amount > balance.pending,
      input.confirmed,
      `${partner.name} has ${formatMoney(balance.pending)} pending. Record ${formatMoney(input.amount)} as an advance against future profit?`,
    );
    const withdrawal = await tx.partnerWithdrawal.create({
      data: {
        partnerId: partner.id,
        kind: input.kind,
        amountPaise: input.amount,
        withdrawnOn: fromDay(input.withdrawnOn),
        method: input.method,
        reference: input.reference,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        userId,
      },
    });
    await post(tx, userId, {
      type: "PARTNER_WITHDRAWAL",
      amount: -input.amount,
      occurredOn: withdrawal.withdrawnOn,
      description: `${WITHDRAWAL_KIND[input.kind]}: ${partner.name}`,
      method: input.method,
      reference: input.reference,
      links: { withdrawalId: withdrawal.id, partnerId: partner.id },
    });
    await audit(tx, {
      userId,
      action: "partner.withdrawal",
      entity: "PartnerWithdrawal",
      entityId: withdrawal.id,
      summary: `${WITHDRAWAL_KIND[input.kind]} of ${formatMoney(input.amount)} by ${partner.name}`,
      before: { pending: balance.pending, reimbursementDue: balance.reimbursementDue },
      after: { amountPaise: input.amount, method: input.method, reference: input.reference },
    });
    return { id: withdrawal.id, number: withdrawal.number };
  });
}

export async function reverseWithdrawal(input: ReversalInput, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const withdrawal = assertReversible(
      await tx.partnerWithdrawal.findUnique({ where: { id: input.id }, include: { reversal: true, transaction: true, partner: { select: { name: true } } } }),
      "withdrawal",
    );
    const entry = await tx.partnerWithdrawal.create({
      data: {
        partnerId: withdrawal.partnerId,
        kind: withdrawal.kind,
        amountPaise: -withdrawal.amountPaise,
        withdrawnOn: todayDate(),
        method: withdrawal.method,
        reference: withdrawal.reference,
        notes: input.reason,
        idempotencyKey: input.idempotencyKey,
        reversalOfId: withdrawal.id,
        userId,
      },
    });
    await post(tx, userId, {
      type: "PARTNER_WITHDRAWAL",
      amount: withdrawal.amountPaise,
      occurredOn: entry.withdrawnOn,
      description: `Reversal of ${code("withdrawal", withdrawal.number)}: ${input.reason}`,
      method: withdrawal.method,
      reference: withdrawal.reference,
      links: { withdrawalId: entry.id, partnerId: withdrawal.partnerId },
      reversesId: withdrawal.transaction!.id,
    });
    await audit(tx, {
      userId,
      action: "partner.withdrawal_reversed",
      entity: "PartnerWithdrawal",
      entityId: withdrawal.id,
      summary: `Reversed ${code("withdrawal", withdrawal.number)} (${formatMoney(withdrawal.amountPaise)}) by ${withdrawal.partner.name}: ${input.reason}`,
      before: { amountPaise: withdrawal.amountPaise },
    });
  });
}

// ---------------------------------------------------------------- Settlements

/**
 * Freezes the split of everything earned on a project that is not settled yet.
 * Later changes to the split, rates or rules only affect what comes after.
 */
export async function settleProject(input: { projectId: string; notes: string | null }, userId: string): Promise<Recorded> {
  return transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: input.projectId }, select: { id: true, number: true, name: true } });
    if (!project) throw notFound("That project");
    const book = await loadBook(tx, [project.id]);
    const entry = book.projects.get(project.id)!;
    const position = projectPosition(book, project.id, today());
    if (Object.values(position.unsettled).every((value) => value === 0n)) throw new AppError("There is nothing new to settle on this project.", "CONFLICT");
    const profit = distributable(position.unsettled);
    if (profit < 0n && position.settledProfit === 0n) throw new AppError("This project has no profit to settle yet. Costs are still higher than what was collected.", "CONFLICT");
    const parts = splitProfit(position.unsettled, entry.hardwareRule, entry.shares);
    const settlement = await tx.partnerSettlement.create({
      data: {
        projectId: project.id,
        settledOn: todayDate(),
        collectedPaise: position.unsettled.collected,
        hardwareCostPaise: position.unsettled.hardwareCost,
        otherExpensePaise: position.unsettled.otherExpense,
        otherCostPaise: position.unsettled.otherCost,
        commissionPaise: position.unsettled.commission,
        distributablePaise: profit,
        hardwareCostRule: entry.hardwareRule,
        notes: input.notes,
        userId,
        lines: {
          create: entry.shares.map((share) => ({ partnerId: share.partnerId, shareBps: share.shareBps, hardwareBps: share.hardwareBps, amountPaise: parts.get(share.partnerId) ?? 0n })),
        },
      },
    });
    const names = new Map(book.partners.map((partner) => [partner.id, partner.name]));
    await audit(tx, {
      userId,
      action: "partner.settlement",
      entity: "PartnerSettlement",
      entityId: settlement.id,
      projectId: project.id,
      summary: `Settled ${formatMoney(profit)} profit on ${code("project", project.number)} ${project.name}`,
      after: Object.fromEntries([...parts].map(([partnerId, amount]) => [names.get(partnerId) ?? partnerId, formatMoney(amount)])),
    });
    return { id: settlement.id, number: settlement.number };
  });
}
