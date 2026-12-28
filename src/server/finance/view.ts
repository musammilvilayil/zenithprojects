import "server-only";
import type { Paise } from "@/lib/money";
import { commissionPosition, projectPosition, type Book, type CommissionPosition } from "./engine";

/** Every commission in the book with its current amounts, by commission ID. */
export function commissionPositions(book: Book): Map<string, CommissionPosition> {
  return new Map(
    book.commissions.map((item) => {
      const project = projectPosition(book, item.projectId);
      return [item.id, commissionPosition(item, project.agreed, project.costs.collected)];
    }),
  );
}

export interface CommissionTotals {
  earned: Paise;
  approved: Paise;
  paid: Paise;
  outstanding: Paise;
  awaitingApproval: Paise;
}

export function commissionTotals(positions: Iterable<CommissionPosition>): CommissionTotals {
  const result: CommissionTotals = { earned: 0n, approved: 0n, paid: 0n, outstanding: 0n, awaitingApproval: 0n };
  for (const item of positions) for (const key of Object.keys(result) as (keyof CommissionTotals)[]) result[key] += item[key];
  return result;
}
