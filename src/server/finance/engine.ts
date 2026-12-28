/**
 * The only place profit, commission and partner balances are calculated.
 * Pure functions over a "book" of money events: the dashboard, reports,
 * partner accounts and project pages all read from here.
 *
 *   distributable profit = collected revenue
 *                        − project expenses (hardware and other)
 *                        − approved referral commission
 *                        − other approved project costs
 *
 * Every figure can be taken "as of" a day. A date range is the difference
 * between two positions, so ranges always add up to the all-time total.
 */
import { HARDWARE_EXPENSES } from "@/lib/labels";
import { percentOf, splitByBps, sum, type Paise } from "@/lib/money";
import { addDays, type Day } from "@/lib/dates";

export type HardwareRule = "SHARED_LIKE_PROFIT" | "SEPARATE_RATIO";

export interface Share {
  partnerId: string;
  shareBps: number;
  hardwareBps: number;
}

export interface BookProject {
  id: string;
  agreed: Paise;
  cancelled: boolean;
  confirmedOn: Day;
  hardwareRule: HardwareRule;
  shares: Share[];
}

export interface MoneyEvent {
  day: Day;
  amount: Paise;
}

export interface BookCommission {
  id: string;
  projectId: string;
  referralId: string;
  type: "PERCENTAGE" | "FIXED" | "CUSTOM";
  rateBps: number | null;
  fixed: Paise | null;
  basis: "AGREED_AMOUNT" | "COLLECTED_PAYMENTS" | "CUSTOM_AMOUNT";
  customBasis: Paise | null;
  cancelled: boolean;
  day: Day;
  adjustments: MoneyEvent[];
  approvals: MoneyEvent[];
  payments: MoneyEvent[];
}

export interface BookSettlement {
  projectId: string;
  day: Day;
  costs: Components;
  lines: { partnerId: string; amount: Paise }[];
}

export interface Book {
  partners: { id: string; position: number; name: string }[];
  projects: Map<string, BookProject>;
  payments: (MoneyEvent & { projectId: string })[];
  expenses: (MoneyEvent & { projectId: string | null; category: string; paidByPartnerId: string | null })[];
  overheadShares: (MoneyEvent & { partnerId: string })[];
  commissions: BookCommission[];
  settlements: BookSettlement[];
  withdrawals: (MoneyEvent & { partnerId: string; kind: "PROFIT" | "REIMBURSEMENT" })[];
}

export interface Components {
  collected: Paise;
  hardwareCost: Paise;
  otherExpense: Paise;
  otherCost: Paise;
  commission: Paise;
}

export const ZERO: Components = { collected: 0n, hardwareCost: 0n, otherExpense: 0n, otherCost: 0n, commission: 0n };

export function distributable(c: Components): Paise {
  return c.collected - c.hardwareCost - c.otherExpense - c.otherCost - c.commission;
}

function combine(a: Components, b: Components, sign: 1n | -1n): Components {
  return {
    collected: a.collected + sign * b.collected,
    hardwareCost: a.hardwareCost + sign * b.hardwareCost,
    otherExpense: a.otherExpense + sign * b.otherExpense,
    otherCost: a.otherCost + sign * b.otherCost,
    commission: a.commission + sign * b.commission,
  };
}

/**
 * Splits project profit between the partners.
 * SHARED_LIKE_PROFIT: hardware is deducted first, then the rest is split.
 * SEPARATE_RATIO: profit before hardware is split, then each partner carries
 * their own share of the hardware bill. Both add up to the same total.
 */
export function splitProfit(c: Components, rule: HardwareRule, shares: readonly Share[]): Map<string, Paise> {
  const profitBps = shares.map((share) => share.shareBps);
  const result = new Map<string, Paise>();
  if (!shares.length) return result;
  if (rule === "SHARED_LIKE_PROFIT" || c.hardwareCost === 0n) {
    splitByBps(distributable(c), profitBps).forEach((amount, index) => result.set(shares[index]!.partnerId, amount));
    return result;
  }
  const beforeHardware = splitByBps(distributable(c) + c.hardwareCost, profitBps);
  const hardware = splitByBps(c.hardwareCost, shares.map((share) => share.hardwareBps));
  shares.forEach((share, index) => result.set(share.partnerId, beforeHardware[index]! - hardware[index]!));
  return result;
}

// ---------------------------------------------------------------- Commission

export interface CommissionRule {
  type: BookCommission["type"];
  rateBps: number | null;
  fixed: Paise | null;
  basis: BookCommission["basis"];
  customBasis: Paise | null;
}

export function commissionAmount(rule: CommissionRule, agreed: Paise, collected: Paise): Paise {
  if (rule.type !== "PERCENTAGE") return rule.fixed ?? 0n;
  const basis = rule.basis === "AGREED_AMOUNT" ? agreed : rule.basis === "COLLECTED_PAYMENTS" ? collected : (rule.customBasis ?? 0n);
  return basis > 0n ? percentOf(basis, rule.rateBps ?? 0) : 0n;
}

export interface CommissionPosition {
  id: string;
  projectId: string;
  referralId: string;
  earned: Paise;
  adjustments: Paise;
  approved: Paise;
  paid: Paise;
  /** Earned but not yet paid, whether or not it is approved. */
  outstanding: Paise;
  awaitingApproval: Paise;
  payable: Paise;
}

export type CommissionState = "PENDING" | "APPROVED" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";

export function commissionState(position: Pick<CommissionPosition, "earned" | "approved" | "paid">, cancelled: boolean): CommissionState {
  if (cancelled) return "CANCELLED";
  if (position.approved <= 0n) return "PENDING";
  if (position.paid <= 0n) return "APPROVED";
  return position.paid >= position.approved && position.earned <= position.approved ? "PAID" : "PARTIALLY_PAID";
}

const upTo = (asOf: Day | null) => (event: { day: Day }) => asOf === null || event.day <= asOf;
const total = (events: readonly MoneyEvent[], asOf: Day | null) => sum(events.filter(upTo(asOf)).map((event) => event.amount));

export function commissionPosition(commission: BookCommission, agreed: Paise, collected: Paise, asOf: Day | null = null): CommissionPosition {
  const adjustments = total(commission.adjustments, asOf);
  const approved = total(commission.approvals, asOf);
  const paid = total(commission.payments, asOf);
  const started = asOf === null || commission.day <= asOf;
  const calculated = started ? commissionAmount(commission, agreed, collected) + adjustments : 0n;
  // A cancelled commission is worth whatever had already been paid.
  const earned = commission.cancelled ? paid : calculated > 0n ? calculated : 0n;
  const positive = (value: Paise) => (value > 0n ? value : 0n);
  return {
    id: commission.id,
    projectId: commission.projectId,
    referralId: commission.referralId,
    earned,
    adjustments,
    approved,
    paid,
    outstanding: positive(earned - paid),
    awaitingApproval: commission.cancelled ? 0n : earned - approved,
    payable: positive(approved - paid),
  };
}

// ---------------------------------------------------------------- Projects

export interface ProjectPosition {
  projectId: string;
  agreed: Paise;
  outstanding: Paise;
  costs: Components;
  distributable: Paise;
  settled: Components;
  settledProfit: Paise;
  unsettled: Components;
  unsettledProfit: Paise;
  /** Frozen settlement lines plus the live split of whatever is not settled yet. */
  allocated: Map<string, Paise>;
  settledByPartner: Map<string, Paise>;
  commission: { earned: Paise; approved: Paise; paid: Paise; outstanding: Paise; awaitingApproval: Paise };
}

export interface Index {
  payments: Map<string, Book["payments"]>;
  expenses: Map<string, Book["expenses"]>;
  commissions: Map<string, BookCommission[]>;
  settlements: Map<string, BookSettlement[]>;
}

function group<T>(items: readonly T[], key: (item: T) => string | null): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    if (id === null) continue;
    const list = map.get(id);
    if (list) list.push(item);
    else map.set(id, [item]);
  }
  return map;
}

const indexes = new WeakMap<Book, Index>();

export function indexBook(book: Book): Index {
  let index = indexes.get(book);
  if (!index) {
    index = {
      payments: group(book.payments, (item) => item.projectId),
      expenses: group(book.expenses, (item) => item.projectId),
      commissions: group(book.commissions, (item) => item.projectId),
      settlements: group(book.settlements, (item) => item.projectId),
    };
    indexes.set(book, index);
  }
  return index;
}

export function projectPosition(book: Book, projectId: string, asOf: Day | null = null): ProjectPosition {
  const project = book.projects.get(projectId);
  if (!project) throw new Error(`Project ${projectId} is not in the book`);
  const index = indexBook(book);
  const before = upTo(asOf);
  const expenses = (index.expenses.get(projectId) ?? []).filter(before);
  const collected = total(index.payments.get(projectId) ?? [], asOf);
  const byCategory = (match: (category: string) => boolean) => sum(expenses.filter((item) => match(item.category)).map((item) => item.amount));
  const commissions = (index.commissions.get(projectId) ?? []).map((item) => commissionPosition(item, project.agreed, collected, asOf));
  const field = (key: "earned" | "approved" | "paid" | "outstanding" | "awaitingApproval") => sum(commissions.map((item) => item[key]));
  const costs: Components = {
    collected,
    hardwareCost: byCategory((category) => HARDWARE_EXPENSES.includes(category)),
    otherCost: byCategory((category) => category === "OTHER_APPROVED_COST"),
    otherExpense: byCategory((category) => !HARDWARE_EXPENSES.includes(category) && category !== "OTHER_APPROVED_COST"),
    commission: field("approved"),
  };
  const settlements = (index.settlements.get(projectId) ?? []).filter(before);
  const settled = settlements.reduce((acc, item) => combine(acc, item.costs, 1n), ZERO);
  const unsettled = combine(costs, settled, -1n);
  const settledByPartner = new Map<string, Paise>();
  for (const line of settlements.flatMap((item) => item.lines)) settledByPartner.set(line.partnerId, (settledByPartner.get(line.partnerId) ?? 0n) + line.amount);
  const allocated = new Map(settledByPartner);
  for (const [partnerId, amount] of splitProfit(unsettled, project.hardwareRule, project.shares)) allocated.set(partnerId, (allocated.get(partnerId) ?? 0n) + amount);
  const due = project.cancelled ? 0n : project.agreed - collected;
  return {
    projectId,
    agreed: project.agreed,
    outstanding: due > 0n ? due : 0n,
    costs,
    distributable: distributable(costs),
    settled,
    settledProfit: distributable(settled),
    unsettled,
    unsettledProfit: distributable(unsettled),
    allocated,
    settledByPartner,
    commission: { earned: field("earned"), approved: costs.commission, paid: field("paid"), outstanding: field("outstanding"), awaitingApproval: field("awaitingApproval") },
  };
}

// ---------------------------------------------------------------- Business totals

export interface PartnerPosition {
  partnerId: string;
  position: number;
  name: string;
  /** Share of project profit, less any general expenses charged to the partner. */
  allocated: Paise;
  projectShare: Paise;
  overheads: Paise;
  withdrawn: Paise;
  /** Allocated minus withdrawn. Negative means the partner has drawn in advance. */
  pending: Paise;
  settled: Paise;
  paidPersonally: Paise;
  reimbursed: Paise;
  reimbursementDue: Paise;
}

export interface Totals {
  agreed: Paise;
  collected: Paise;
  outstanding: Paise;
  projectExpenses: Paise;
  generalExpenses: Paise;
  expenses: Paise;
  commissionEarned: Paise;
  commissionApproved: Paise;
  commissionPaid: Paise;
  commissionOutstanding: Paise;
  commissionAwaitingApproval: Paise;
  projectProfit: Paise;
  withdrawn: Paise;
  cash: Paise;
  partners: PartnerPosition[];
}

export interface Scope {
  /** Limits the figures to these projects. General expenses and withdrawals are then left out. */
  projectIds?: ReadonlySet<string>;
}

export function totalsAsOf(book: Book, asOf: Day | null = null, scope: Scope = {}): Totals {
  const ids = [...book.projects.keys()].filter((id) => !scope.projectIds || scope.projectIds.has(id));
  const positions = ids.map((id) => projectPosition(book, id, asOf));
  const pick = (value: (position: ProjectPosition) => Paise) => sum(positions.map(value));
  const general = scope.projectIds ? [] : book.expenses.filter((item) => item.projectId === null);
  const withdrawals = scope.projectIds ? [] : book.withdrawals;
  const overheadShares = scope.projectIds ? [] : book.overheadShares;
  const personal = book.expenses.filter((item) => item.paidByPartnerId !== null && (!scope.projectIds || (item.projectId !== null && scope.projectIds.has(item.projectId))));
  const agreed = sum(
    ids.map((id) => book.projects.get(id)!).filter((project) => !project.cancelled && (asOf === null || project.confirmedOn <= asOf)).map((project) => project.agreed),
  );
  const projectExpenses = pick((item) => item.costs.hardwareCost + item.costs.otherExpense + item.costs.otherCost);
  const generalExpenses = total(general, asOf);
  const collected = pick((item) => item.costs.collected);
  const commissionPaid = pick((item) => item.commission.paid);
  const paidPersonally = total(personal, asOf);
  const withdrawn = total(withdrawals, asOf);
  const partners = [...book.partners]
    .sort((a, b) => a.position - b.position)
    .map((partner): PartnerPosition => {
      const mine = <T extends { partnerId: string }>(items: readonly T[]) => items.filter((item) => item.partnerId === partner.id);
      const projectShare = pick((item) => item.allocated.get(partner.id) ?? 0n);
      const overheads = total(mine(overheadShares), asOf);
      const profitDrawn = total(mine(withdrawals).filter((item) => item.kind === "PROFIT"), asOf);
      const reimbursed = total(mine(withdrawals).filter((item) => item.kind === "REIMBURSEMENT"), asOf);
      const paid = total(personal.filter((item) => item.paidByPartnerId === partner.id), asOf);
      return {
        partnerId: partner.id,
        position: partner.position,
        name: partner.name,
        allocated: projectShare - overheads,
        projectShare,
        overheads,
        withdrawn: profitDrawn,
        pending: projectShare - overheads - profitDrawn,
        settled: pick((item) => item.settledByPartner.get(partner.id) ?? 0n),
        paidPersonally: paid,
        reimbursed,
        reimbursementDue: paid - reimbursed,
      };
    });
  return {
    agreed,
    collected,
    outstanding: pick((item) => (asOf === null || book.projects.get(item.projectId)!.confirmedOn <= asOf ? item.outstanding : 0n)),
    projectExpenses,
    generalExpenses,
    expenses: projectExpenses + generalExpenses,
    commissionEarned: pick((item) => item.commission.earned),
    commissionApproved: pick((item) => item.commission.approved),
    commissionPaid,
    commissionOutstanding: pick((item) => item.commission.outstanding),
    commissionAwaitingApproval: pick((item) => item.commission.awaitingApproval),
    projectProfit: pick((item) => item.distributable),
    withdrawn,
    // Money a partner spent personally never left the business account; the reimbursement does.
    cash: collected - (projectExpenses + generalExpenses - paidPersonally) - commissionPaid - withdrawn,
    partners,
  };
}

/** Movement inside a range: position at the end minus position the day before it starts. Balances stay "as of" the end. */
export function totalsForRange(book: Book, range: { from: Day | null; to: Day | null }, scope: Scope = {}): Totals {
  const end = totalsAsOf(book, range.to, scope);
  if (!range.from) return end;
  const start = totalsAsOf(book, addDays(range.from, -1), scope);
  return {
    agreed: end.agreed - start.agreed,
    collected: end.collected - start.collected,
    outstanding: end.outstanding,
    projectExpenses: end.projectExpenses - start.projectExpenses,
    generalExpenses: end.generalExpenses - start.generalExpenses,
    expenses: end.expenses - start.expenses,
    commissionEarned: end.commissionEarned - start.commissionEarned,
    commissionApproved: end.commissionApproved - start.commissionApproved,
    commissionPaid: end.commissionPaid - start.commissionPaid,
    commissionOutstanding: end.commissionOutstanding,
    commissionAwaitingApproval: end.commissionAwaitingApproval,
    projectProfit: end.projectProfit - start.projectProfit,
    withdrawn: end.withdrawn - start.withdrawn,
    cash: end.cash,
    partners: end.partners.map((partner, index) => {
      const earlier = start.partners[index]!;
      return {
        ...partner,
        allocated: partner.allocated - earlier.allocated,
        projectShare: partner.projectShare - earlier.projectShare,
        overheads: partner.overheads - earlier.overheads,
        withdrawn: partner.withdrawn - earlier.withdrawn,
        settled: partner.settled - earlier.settled,
        paidPersonally: partner.paidPersonally - earlier.paidPersonally,
        reimbursed: partner.reimbursed - earlier.reimbursed,
      };
    }),
  };
}
