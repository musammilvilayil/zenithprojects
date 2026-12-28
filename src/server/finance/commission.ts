import "server-only";
import { formatBps, formatMoney, parsePercent, parseRupees, type Paise } from "@/lib/money";
import { code, COMMISSION_BASIS } from "@/lib/labels";
import { fromDay, today } from "@/lib/dates";
import { audit } from "../audit";
import { transaction, type Tx } from "../db";
import { AppError, notFound } from "../errors";
import { notifyPartners } from "../notifications/notify";
import { commissionPosition, commissionState, projectPosition, type CommissionPosition } from "./engine";
import { loadBook } from "./book";

export interface RuleInput {
  commissionType: "PERCENTAGE" | "FIXED" | "CUSTOM";
  rate?: string | null;
  fixed?: string | null;
  basis: "AGREED_AMOUNT" | "COLLECTED_PAYMENTS" | "CUSTOM_AMOUNT";
}

export interface RuleValues {
  type: RuleInput["commissionType"];
  rateBps: number | null;
  fixedPaise: Paise | null;
  basis: RuleInput["basis"];
}

/** Validates the commission fields of a form. `forProject` also demands an amount for custom commissions. */
export function readRule(input: RuleInput, forProject: boolean): RuleValues {
  if (input.commissionType === "PERCENTAGE") {
    const rateBps = parsePercent(input.rate ?? "");
    if (rateBps === null) throw new AppError("Check the highlighted fields.", "INVALID", { rate: "Enter a percentage from 0 to 100" });
    return { type: "PERCENTAGE", rateBps, fixedPaise: null, basis: input.basis };
  }
  const fixedPaise = input.fixed?.trim() ? parseRupees(input.fixed) : null;
  if (fixedPaise !== null && fixedPaise < 0n) throw new AppError("Check the highlighted fields.", "INVALID", { fixed: "The amount cannot be negative" });
  if (fixedPaise === null && (input.commissionType === "FIXED" || forProject)) {
    throw new AppError("Check the highlighted fields.", "INVALID", { fixed: "Enter the commission amount" });
  }
  return { type: input.commissionType, rateBps: null, fixedPaise, basis: "AGREED_AMOUNT" };
}

export function describeRule(rule: { type: string; rateBps: number | null; fixedPaise: Paise | null; basis: string }): string {
  if (rule.type === "PERCENTAGE") return `${formatBps(rule.rateBps)} of ${COMMISSION_BASIS[rule.basis as keyof typeof COMMISSION_BASIS].toLowerCase()}`;
  if (rule.type === "FIXED") return `${formatMoney(rule.fixedPaise)} fixed`;
  return rule.fixedPaise === null ? "Set per project" : `${formatMoney(rule.fixedPaise)} custom`;
}

export function currentRule(tx: Tx, referralId: string) {
  return tx.referralCommissionRule.findFirst({ where: { referralId, endsAt: null }, orderBy: { startsAt: "desc" } });
}

/**
 * Copies the commission rule onto the project. From here on the project keeps
 * its own copy, so later changes to the referral's rate cannot reach it.
 * The unique (projectId, referralId) key makes a second commission impossible.
 */
export async function snapshotCommission(
  tx: Tx,
  input: { projectId: string; referralId: string; override?: RuleValues | null; customBasis?: Paise | null },
): Promise<string | null> {
  const existing = await tx.projectCommission.findUnique({ where: { projectId_referralId: { projectId: input.projectId, referralId: input.referralId } } });
  if (existing) throw new AppError("This project already has a commission for that referral person.", "CONFLICT");
  const rule = input.override ? null : await currentRule(tx, input.referralId);
  const values: RuleValues | null = input.override ?? (rule && { type: rule.type, rateBps: rule.rateBps, fixedPaise: rule.fixedPaise, basis: rule.basis });
  if (!values) return null;
  if (values.type === "CUSTOM" && values.fixedPaise === null) {
    throw new AppError("This person's commission is set per project. Choose “Set a rate only for this project” and enter the amount.", "INVALID", { commissionMode: "Choose a rate only for this project" });
  }
  if (values.basis === "CUSTOM_AMOUNT" && !input.customBasis) {
    if (!input.override) throw new AppError("This person's percentage applies to a custom amount. Choose “Set a rate only for this project” and enter that amount.", "INVALID", { commissionMode: "Choose a rate only for this project" });
    throw new AppError("Check the highlighted fields.", "INVALID", { customBasis: "Enter the amount the percentage applies to" });
  }
  const created = await tx.projectCommission.create({
    data: {
      projectId: input.projectId,
      referralId: input.referralId,
      ruleId: rule?.id ?? null,
      source: input.override ? "PROJECT_SPECIFIC" : "REFERRAL_DEFAULT",
      ...values,
      customBasisPaise: values.basis === "CUSTOM_AMOUNT" ? input.customBasis : null,
    },
  });
  return created.id;
}

async function readPosition(tx: Tx, commissionId: string) {
  const commission = await tx.projectCommission.findUnique({
    where: { id: commissionId },
    include: { project: { select: { id: true, number: true, name: true } }, referral: { select: { id: true, name: true } } },
  });
  if (!commission) throw notFound("That commission");
  const book = await loadBook(tx, [commission.projectId]);
  const collected = projectPosition(book, commission.projectId).costs.collected;
  const entry = book.commissions.find((item) => item.id === commissionId)!;
  return { commission, position: commissionPosition(entry, book.projects.get(commission.projectId)!.agreed, collected) };
}

/** Keeps the stored status in step with the amounts after any payment, approval or price change. */
export async function syncCommissionStatuses(tx: Tx, projectId: string): Promise<Map<string, CommissionPosition>> {
  const book = await loadBook(tx, [projectId]);
  const positions = new Map<string, CommissionPosition>();
  if (!book.commissions.length) return positions;
  const collected = projectPosition(book, projectId).costs.collected;
  const stored = new Map((await tx.projectCommission.findMany({ where: { projectId }, select: { id: true, status: true } })).map((row) => [row.id, row.status]));
  for (const item of book.commissions) {
    const position = commissionPosition(item, book.projects.get(projectId)!.agreed, collected);
    const status = commissionState(position, item.cancelled);
    positions.set(item.id, position);
    if (stored.get(item.id) !== status) await tx.projectCommission.update({ where: { id: item.id }, data: { status } });
  }
  return positions;
}

export async function approveCommission(input: { commissionId: string; note: string | null }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const { commission, position } = await readPosition(tx, input.commissionId);
    if (commission.status === "CANCELLED") throw new AppError("This commission was cancelled.", "CONFLICT");
    if (position.awaitingApproval === 0n) throw new AppError("There is nothing new to approve.", "CONFLICT");
    if (position.earned < position.paid) throw new AppError("More has been paid than the commission is now worth. Reverse a payment or add an adjustment first.", "CONFLICT");
    await tx.commissionApproval.create({ data: { commissionId: commission.id, amountPaise: position.awaitingApproval, approvedOn: fromDay(today()), note: input.note, userId } });
    await syncCommissionStatuses(tx, commission.projectId);
    await audit(tx, {
      userId,
      action: "commission.approved",
      entity: "ProjectCommission",
      entityId: commission.id,
      projectId: commission.projectId,
      summary: `Approved ${formatMoney(position.earned)} commission for ${commission.referral.name} on ${code("project", commission.project.number)}`,
      before: { approved: position.approved },
      after: { approved: position.earned },
    });
  });
}

export async function adjustCommission(input: { commissionId: string; amount: Paise; reason: string }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const { commission, position } = await readPosition(tx, input.commissionId);
    if (commission.status === "CANCELLED") throw new AppError("This commission was cancelled.", "CONFLICT");
    if (position.earned + input.amount < position.paid) {
      throw new AppError("That would take the commission below what has already been paid.", "INVALID", { amount: `Already paid: ${formatMoney(position.paid)}` });
    }
    await tx.commissionAdjustment.create({ data: { commissionId: commission.id, amountPaise: input.amount, reason: input.reason, userId } });
    await syncCommissionStatuses(tx, commission.projectId);
    await audit(tx, {
      userId,
      action: "commission.adjusted",
      entity: "ProjectCommission",
      entityId: commission.id,
      projectId: commission.projectId,
      summary: `Adjusted ${commission.referral.name}'s commission on ${code("project", commission.project.number)} by ${formatMoney(input.amount)}: ${input.reason}`,
      before: { earned: position.earned },
      after: { earned: position.earned + input.amount },
    });
  });
}

/** Stops the commission at whatever has already been paid. */
export async function cancelCommission(input: { commissionId: string; reason: string }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const { commission, position } = await readPosition(tx, input.commissionId);
    if (commission.status === "CANCELLED") throw new AppError("This commission is already cancelled.", "CONFLICT");
    const release = position.paid - position.approved;
    if (release !== 0n) {
      await tx.commissionApproval.create({ data: { commissionId: commission.id, amountPaise: release, approvedOn: fromDay(today()), note: `Cancelled: ${input.reason}`, userId } });
    }
    await tx.projectCommission.update({ where: { id: commission.id }, data: { status: "CANCELLED" } });
    await audit(tx, {
      userId,
      action: "commission.cancelled",
      entity: "ProjectCommission",
      entityId: commission.id,
      projectId: commission.projectId,
      summary: `Cancelled ${commission.referral.name}'s commission on ${code("project", commission.project.number)}: ${input.reason}`,
      before: { earned: position.earned, approved: position.approved },
      after: { earned: position.paid, approved: position.paid },
    });
  });
}

export async function addCommission(
  input: { projectId: string; referralId: string; override: RuleValues | null; customBasis: Paise | null },
  userId: string,
): Promise<void> {
  await transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: input.projectId }, select: { id: true, number: true } });
    const referral = await tx.referral.findUnique({ where: { id: input.referralId }, select: { name: true } });
    if (!project || !referral) throw notFound("That project or referral person");
    const commissionId = await snapshotCommission(tx, input);
    if (!commissionId) throw new AppError("This person has no commission rate. Choose “Only for this project” and enter one.", "INVALID");
    await audit(tx, {
      userId,
      action: "commission.created",
      entity: "ProjectCommission",
      entityId: commissionId,
      projectId: project.id,
      summary: `Added a commission for ${referral.name} on ${code("project", project.number)}`,
    });
    await notifyPartners(tx, {
      type: "COMMISSION_PENDING",
      title: `Commission to approve: ${referral.name}`,
      body: code("project", project.number),
      href: `/projects/${project.id}?tab=finance`,
      dedupeKey: `commission:${commissionId}`,
    });
  });
}
