import "server-only";
import { cache } from "react";
import { toDay, today } from "@/lib/dates";
import { all, db, type Db } from "../db";
import type { Book } from "./engine";

/**
 * Loads the money events the engine needs. Pass project IDs to load a slice.
 * Only a few small columns per row are read, so this stays quick for years of records.
 */
export async function loadBook(client: Db, projectIds?: string[]): Promise<Book> {
  const inProjects = projectIds ? { projectId: { in: projectIds } } : {};
  const [partners, projects, payments, expenses, shares, commissions, settlements, withdrawals] = await all(client, [
    client.partner.findMany({ select: { id: true, position: true, name: true }, orderBy: { position: "asc" } }),
    client.project.findMany({
      where: projectIds ? { id: { in: projectIds } } : {},
      select: {
        id: true,
        agreedPaise: true,
        status: true,
        confirmedOn: true,
        hardwareCostRule: true,
        allocations: { select: { partnerId: true, shareBps: true, hardwareBps: true, partner: { select: { position: true } } } },
      },
    }),
    client.payment.findMany({ where: inProjects, select: { projectId: true, paidOn: true, amountPaise: true } }),
    client.expense.findMany({ where: inProjects, select: { projectId: true, spentOn: true, amountPaise: true, category: true, paidByPartnerId: true } }),
    projectIds ? [] : client.expenseShare.findMany({ select: { partnerId: true, amountPaise: true, expense: { select: { spentOn: true } } } }),
    client.projectCommission.findMany({
      where: inProjects,
      include: {
        adjustments: { select: { amountPaise: true, createdAt: true } },
        approvals: { select: { amountPaise: true, approvedOn: true } },
        payments: { select: { amountPaise: true, paidOn: true } },
      },
    }),
    client.partnerSettlement.findMany({ where: inProjects, include: { lines: { select: { partnerId: true, amountPaise: true } } } }),
    projectIds ? [] : client.partnerWithdrawal.findMany({ select: { partnerId: true, kind: true, withdrawnOn: true, amountPaise: true } }),
  ]);
  return {
    partners,
    projects: new Map(
      projects.map((project) => [
        project.id,
        {
          id: project.id,
          agreed: project.agreedPaise,
          cancelled: project.status === "CANCELLED",
          confirmedOn: toDay(project.confirmedOn),
          hardwareRule: project.hardwareCostRule,
          shares: [...project.allocations]
            .sort((a, b) => a.partner.position - b.partner.position)
            .map(({ partnerId, shareBps, hardwareBps }) => ({ partnerId, shareBps, hardwareBps })),
        },
      ]),
    ),
    payments: payments.map((item) => ({ projectId: item.projectId, day: toDay(item.paidOn), amount: item.amountPaise })),
    expenses: expenses.map((item) => ({ projectId: item.projectId, day: toDay(item.spentOn), amount: item.amountPaise, category: item.category, paidByPartnerId: item.paidByPartnerId })),
    overheadShares: shares.map((item) => ({ partnerId: item.partnerId, day: toDay(item.expense.spentOn), amount: item.amountPaise })),
    commissions: commissions.map((item) => ({
      id: item.id,
      projectId: item.projectId,
      referralId: item.referralId,
      type: item.type,
      rateBps: item.rateBps,
      fixed: item.fixedPaise,
      basis: item.basis,
      customBasis: item.customBasisPaise,
      cancelled: item.status === "CANCELLED",
      day: today(item.snapshotAt),
      adjustments: item.adjustments.map((row) => ({ day: today(row.createdAt), amount: row.amountPaise })),
      approvals: item.approvals.map((row) => ({ day: toDay(row.approvedOn), amount: row.amountPaise })),
      payments: item.payments.map((row) => ({ day: toDay(row.paidOn), amount: row.amountPaise })),
    })),
    settlements: settlements.map((item) => ({
      projectId: item.projectId,
      day: toDay(item.settledOn),
      costs: {
        collected: item.collectedPaise,
        hardwareCost: item.hardwareCostPaise,
        otherExpense: item.otherExpensePaise,
        otherCost: item.otherCostPaise,
        commission: item.commissionPaise,
      },
      lines: item.lines.map((line) => ({ partnerId: line.partnerId, amount: line.amountPaise })),
    })),
    withdrawals: withdrawals.map((item) => ({ partnerId: item.partnerId, kind: item.kind, day: toDay(item.withdrawnOn), amount: item.amountPaise })),
  };
}

/** The whole book, loaded once per request. */
export const getBook = cache(() => loadBook(db));
