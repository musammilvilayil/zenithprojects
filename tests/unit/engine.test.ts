import { describe, expect, it } from "vitest";
import { commissionAmount, commissionPosition, commissionState, distributable, projectPosition, splitProfit, totalsAsOf, totalsForRange, ZERO, type Book, type BookCommission } from "@/server/finance/engine";

const R = 100n;
const shares = [
  { partnerId: "a", shareBps: 5000, hardwareBps: 5000 },
  { partnerId: "b", shareBps: 5000, hardwareBps: 5000 },
];
const commission = (changes: Partial<BookCommission> = {}): BookCommission => ({ id: "c", projectId: "p", referralId: "r", type: "PERCENTAGE", rateBps: 1000, fixed: null, basis: "AGREED_AMOUNT", customBasis: null, cancelled: false, day: "2026-01-01", adjustments: [], approvals: [], payments: [], ...changes });

function book(changes: Partial<Book> = {}): Book {
  return {
    partners: [
      { id: "a", position: 1, name: "A" },
      { id: "b", position: 2, name: "B" },
    ],
    projects: new Map([["p", { id: "p", agreed: 30_000n * R, cancelled: false, confirmedOn: "2026-01-01", hardwareRule: "SHARED_LIKE_PROFIT", shares }]]),
    payments: [],
    expenses: [],
    overheadShares: [],
    commissions: [],
    settlements: [],
    withdrawals: [],
    ...changes,
  };
}

describe("profit", () => {
  it("matches the worked example: 30,000 − 3,000 − 2,000 = 25,000, or 12,500 each", () => {
    const position = projectPosition(
      book({
        payments: [{ projectId: "p", day: "2026-01-05", amount: 30_000n * R }],
        expenses: [{ projectId: "p", day: "2026-01-06", amount: 2000n * R, category: "SOFTWARE", paidByPartnerId: null }],
        commissions: [commission({ approvals: [{ day: "2026-01-07", amount: 3000n * R }] })],
      }),
      "p",
    );
    expect(position.distributable).toBe(25_000n * R);
    expect([...position.allocated.values()]).toEqual([12_500n * R, 12_500n * R]);
  });

  it("splits hardware by its own ratio and still adds up", () => {
    const costs = { ...ZERO, collected: 1_000_001n, hardwareCost: 300_001n, otherExpense: 7n };
    const parts = splitProfit(costs, "SEPARATE_RATIO", [
      { partnerId: "a", shareBps: 6000, hardwareBps: 3333 },
      { partnerId: "b", shareBps: 4000, hardwareBps: 6667 },
    ]);
    expect(parts.get("a")! + parts.get("b")!).toBe(distributable(costs));
  });

  it("does not count a cancelled project's balance as owed", () => {
    const cancelled = book();
    cancelled.projects.get("p")!.cancelled = true;
    expect(projectPosition(cancelled, "p").outstanding).toBe(0n);
  });
});

describe("commission", () => {
  it("follows its rule and basis", () => {
    const rule = commission();
    expect(commissionAmount(rule, 30_000n * R, 0n)).toBe(3000n * R);
    expect(commissionAmount({ ...rule, basis: "COLLECTED_PAYMENTS" }, 30_000n * R, 5000n * R)).toBe(500n * R);
    expect(commissionAmount({ ...rule, basis: "CUSTOM_AMOUNT", customBasis: 10_000n * R }, 1n, 1n)).toBe(1000n * R);
    expect(commissionAmount({ ...rule, type: "FIXED", fixed: 750n * R }, 1n, 1n)).toBe(750n * R);
  });

  it("moves through its states", () => {
    const state = (earned: bigint, approved: bigint, paid: bigint, cancelled = false) => commissionState({ earned, approved, paid }, cancelled);
    expect([state(10n, 0n, 0n), state(10n, 10n, 0n), state(10n, 10n, 4n), state(10n, 10n, 10n), state(12n, 10n, 10n), state(0n, 0n, 0n, true)]).toEqual(["PENDING", "APPROVED", "PARTIALLY_PAID", "PAID", "PARTIALLY_PAID", "CANCELLED"]);
  });

  it("is never worth less than nothing", () => {
    expect(commissionPosition(commission({ adjustments: [{ day: "2026-01-02", amount: -9000n * R }] }), 30_000n * R, 0n).earned).toBe(0n);
  });
});

describe("date ranges", () => {
  it("add up to the all-time total, whatever the split", () => {
    const events = book({
      payments: ["2026-01-05", "2026-02-10", "2026-03-31", "2026-04-01"].map((day, index) => ({ projectId: "p", day, amount: BigInt(index + 1) * 1111n })),
      expenses: ["2026-01-31", "2026-02-01"].map((day) => ({ projectId: "p", day, amount: 333n, category: "COMPONENTS", paidByPartnerId: null })),
      commissions: [commission({ approvals: [{ day: "2026-02-15", amount: 500n }], payments: [{ day: "2026-03-01", amount: 200n }] })],
      withdrawals: [{ partnerId: "a", kind: "PROFIT", day: "2026-03-05", amount: 400n }],
    });
    const all = totalsAsOf(events);
    const parts = [
      { from: null, to: "2026-01-31" },
      { from: "2026-02-01", to: "2026-03-31" },
      { from: "2026-04-01", to: null },
    ].map((range) => totalsForRange(events, range));
    for (const field of ["collected", "expenses", "projectProfit", "commissionPaid", "withdrawn"] as const) expect([field, parts.reduce((total, part) => total + part[field], 0n)]).toEqual([field, all[field]]);
    // Cash is a balance, so a range shows it as it stood on the last day.
    expect(parts.map((part) => part.cash)).toEqual([1111n - 333n, 1111n * 6n - 666n - 200n - 400n, all.cash]);
    expect(all.partners[0]!.pending + all.partners[1]!.pending + all.withdrawn).toBe(all.projectProfit);
  });
});
