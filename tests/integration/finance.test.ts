import { beforeAll, describe, expect, it } from "vitest";
import { adjustCommission, approveCommission, cancelCommission, payCommission, recordExpense, recordPayment, recordWithdrawal, reversePayment, reverseWithdrawal, settleProject } from "@/actions/finance";
import { saveReferral } from "@/actions/crm";
import { archiveProject, createProject, updateProject } from "@/actions/projects";
import { today } from "@/lib/dates";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { commissionPosition, projectPosition, totalsAsOf } from "@/server/finance/engine";
import { getProfitRules } from "@/server/settings";
import { projectDefaults } from "@/server/projects/view";
import { createWorld, expenseInput, fails, key, ok, paymentInput, projectInput, referralInput, signIn, withdrawalInput, type World } from "../support/world";

let world: World;
beforeAll(async () => {
  world = await createWorld();
  await signIn();
});

const RUPEE = 100n;
const position = async (projectId: string) => projectPosition(await loadBook(db), projectId);
const totals = async () => totalsAsOf(await loadBook(db));
const partner = async (id: string) => (await totals()).partners.find((item) => item.partnerId === id)!;
const commissionOf = async (projectId: string) => {
  const book = await loadBook(db);
  const entry = book.commissions.find((item) => item.projectId === projectId)!;
  const project = projectPosition(book, projectId);
  return commissionPosition(entry, project.agreed, project.costs.collected);
};

describe("Workflow B: three payments on a ₹30,000 project", () => {
  it("moves collected and outstanding by exactly each payment", async () => {
    const { id } = ok(await createProject(projectInput({ name: "Workflow B", agreed: "30,000" })));
    expect(await position(id)).toMatchObject({ agreed: 30_000n * RUPEE, outstanding: 30_000n * RUPEE });
    const types = ["ADVANCE", "SECOND_INSTALLMENT", "FINAL_PAYMENT"] as const;
    for (const [index, type] of types.entries()) {
      ok(await recordPayment(paymentInput(id, "10000", { type, method: (["UPI", "CASH", "BANK_TRANSFER"] as const)[index]!, confirmed: index > 0 })));
      const now = await position(id);
      expect(now.costs.collected).toBe(BigInt(index + 1) * 10_000n * RUPEE);
      expect(now.outstanding).toBe(BigInt(2 - index) * 10_000n * RUPEE);
    }
    expect(await db.financialTransaction.count({ where: { projectId: id, type: "PAYMENT" } })).toBe(3);
    // Nothing is outstanding now, so another payment has to be confirmed.
    expect(fails(await recordPayment(paymentInput(id, "1"))).code).toBe("CONFIRM");
  });

  it("records one payment when the same form is sent twice, even at the same moment", async () => {
    const { id } = ok(await createProject(projectInput({ name: "Double click" })));
    const input = paymentInput(id, "5000");
    const results = await Promise.all([recordPayment(input), recordPayment(input), recordPayment(input)]);
    for (const result of results.filter((item) => !item.ok)) expect(fails(result).code).toBe("CONFLICT");
    ok(await recordPayment(input));
    expect(await db.payment.count({ where: { projectId: id } })).toBe(1);
    expect((await position(id)).costs.collected).toBe(5000n * RUPEE);
  });

  it("asks before saving a look-alike and refuses a repeated bank reference", async () => {
    const { id } = ok(await createProject(projectInput({ name: "Look-alike" })));
    ok(await recordPayment(paymentInput(id, "2000", { reference: "UTR-100" })));
    expect(fails(await recordPayment(paymentInput(id, "2000"))).code).toBe("CONFIRM");
    expect(fails(await recordPayment(paymentInput(id, "2500", { reference: "utr-100" }))).fields).toHaveProperty("reference");
  });

  it("corrects by reversal and leaves both entries in place", async () => {
    const { id } = ok(await createProject(projectInput({ name: "Reversal" })));
    const payment = ok(await recordPayment(paymentInput(id, "7000")));
    ok(await reversePayment({ id: payment.id, reason: "Entered on the wrong project", idempotencyKey: key() }));
    expect((await position(id)).costs.collected).toBe(0n);
    expect(await db.payment.count({ where: { projectId: id } })).toBe(2);
    expect(fails(await reversePayment({ id: payment.id, reason: "Again", idempotencyKey: key() })).code).toBe("CONFLICT");
    ok(await recordPayment(paymentInput(id, "3000")));
    ok(await recordPayment(paymentInput(id, "1000", { type: "REFUND" })));
    expect((await position(id)).costs.collected).toBe(2000n * RUPEE);
    expect(fails(await recordPayment(paymentInput(id, "2001", { type: "REFUND" }))).code).toBe("INVALID");
  });
});

describe("Workflow C: commission rate history", () => {
  it("keeps the old rate on old projects after the rate changes", async () => {
    const referral = ok(await saveReferral(referralInput({ name: "Rate change", phone: "9400000201" })));
    const old = ok(await createProject(projectInput({ name: "At ten percent", referralSource: "REFERRAL_PERSON", referralId: referral.id })));
    expect((await commissionOf(old.id)).earned).toBe(3000n * RUPEE);

    ok(await saveReferral({ ...referralInput({ name: "Rate change", phone: "9400000201", rate: "15" }), id: referral.id }));
    const next = ok(await createProject(projectInput({ name: "At fifteen percent", referralSource: "REFERRAL_PERSON", referralId: referral.id })));
    expect((await commissionOf(old.id)).earned).toBe(3000n * RUPEE);
    expect((await commissionOf(next.id)).earned).toBe(4500n * RUPEE);
    expect(await db.referralCommissionRule.count({ where: { referralId: referral.id } })).toBe(2);
  });

  it("supports fixed, collected-based and project-only commissions", async () => {
    const fixed = ok(await saveReferral(referralInput({ name: "Fixed", phone: "9400000202", commissionType: "FIXED", rate: "", fixed: "1500" })));
    const one = ok(await createProject(projectInput({ name: "Fixed commission", referralSource: "REFERRAL_PERSON", referralId: fixed.id })));
    expect((await commissionOf(one.id)).earned).toBe(1500n * RUPEE);

    const collected = ok(await saveReferral(referralInput({ name: "Collected", phone: "9400000203", basis: "COLLECTED_PAYMENTS" })));
    const two = ok(await createProject(projectInput({ name: "Commission on collections", referralSource: "REFERRAL_PERSON", referralId: collected.id })));
    expect((await commissionOf(two.id)).earned).toBe(0n);
    ok(await recordPayment(paymentInput(two.id, "12000")));
    expect((await commissionOf(two.id)).earned).toBe(1200n * RUPEE);

    const three = ok(await createProject(projectInput({ name: "Own rate", referralSource: "REFERRAL_PERSON", referralId: fixed.id, commissionMode: "PROJECT", commissionType: "PERCENTAGE", rate: "7.5", basis: "CUSTOM_AMOUNT", customBasis: "20000" })));
    expect((await commissionOf(three.id)).earned).toBe(1500n * RUPEE);
  });

  it("adjusts with a reason, pays in parts, and never pays more than was approved", async () => {
    const referral = ok(await saveReferral(referralInput({ name: "Partial", phone: "9400000204" })));
    const project = ok(await createProject(projectInput({ name: "Paid in parts", referralSource: "REFERRAL_PERSON", referralId: referral.id })));
    const { id } = await commissionOf(project.id);
    const pay = (amount: string, changes = {}) => payCommission({ commissionId: id, amount, paidOn: today(), method: "UPI", reference: "", notes: "", idempotencyKey: key(), ...changes });
    const status = async () => (await db.projectCommission.findUniqueOrThrow({ where: { id } })).status;
    expect(fails(await pay("100")).error).toContain("Approve");
    ok(await adjustCommission({ commissionId: id, amount: "-500", reason: "Client asked for a discount" }));
    ok(await approveCommission({ commissionId: id, note: "" }));
    expect(await status()).toBe("APPROVED");
    ok(await pay("1000"));
    expect(await status()).toBe("PARTIALLY_PAID");
    expect(fails(await pay("1500.01")).code).toBe("INVALID");
    ok(await pay("1500"));
    expect(await status()).toBe("PAID");
    expect(fails(await approveCommission({ commissionId: id, note: "" })).code).toBe("CONFLICT");
    expect(await commissionOf(project.id)).toMatchObject({ earned: 2500n * RUPEE, paid: 2500n * RUPEE, outstanding: 0n });
  });

  it("a cancelled commission goes back to the partners", async () => {
    const referral = ok(await saveReferral(referralInput({ name: "Cancelled", phone: "9400000205" })));
    const project = ok(await createProject(projectInput({ name: "Commission cancelled", referralSource: "REFERRAL_PERSON", referralId: referral.id })));
    ok(await recordPayment(paymentInput(project.id, "30000")));
    const { id } = await commissionOf(project.id);
    ok(await approveCommission({ commissionId: id, note: "" }));
    expect((await position(project.id)).distributable).toBe(27_000n * RUPEE);
    ok(await cancelCommission({ commissionId: id, reason: "Referral was a mistake" }));
    expect((await position(project.id)).distributable).toBe(30_000n * RUPEE);
  });
});

describe("Workflow D: profit, shares and withdrawals", () => {
  it("₹30,000 less ₹3,000 commission and ₹2,000 expense leaves ₹12,500 each", async () => {
    const before = { one: await partner(world.partner1), two: await partner(world.partner2) };
    const referral = ok(await saveReferral(referralInput({ name: "Workflow D", phone: "9400000206" })));
    const { id } = ok(await createProject(projectInput({ name: "Workflow D", referralSource: "REFERRAL_PERSON", referralId: referral.id })));
    ok(await recordPayment(paymentInput(id, "30000")));
    ok(await recordExpense(expenseInput(id, "2000")));
    // Not approved yet, so it is not a cost yet.
    expect((await position(id)).distributable).toBe(28_000n * RUPEE);
    ok(await approveCommission({ commissionId: (await commissionOf(id)).id, note: "" }));
    const now = await position(id);
    expect(now.distributable).toBe(25_000n * RUPEE);
    expect([...now.allocated.values()]).toEqual([12_500n * RUPEE, 12_500n * RUPEE]);

    ok(await recordWithdrawal(withdrawalInput(world.partner1, "5000")));
    const one = await partner(world.partner1);
    const two = await partner(world.partner2);
    expect(one.allocated - before.one.allocated).toBe(12_500n * RUPEE);
    expect(one.pending - before.one.pending).toBe(7_500n * RUPEE);
    expect(two.pending - before.two.pending).toBe(12_500n * RUPEE);
    // Taking profit out is not an expense.
    expect((await position(id)).costs.otherExpense).toBe(2000n * RUPEE);

    ok(await settleProject({ projectId: id, notes: "" }));
    const settled = await position(id);
    expect(settled.settledProfit).toBe(25_000n * RUPEE);
    expect(settled.unsettledProfit).toBe(0n);
    expect(fails(await settleProject({ projectId: id, notes: "" })).code).toBe("CONFLICT");
  });

  it("a settled split stays as it was when the shares change later", async () => {
    const { id } = ok(await createProject(projectInput({ name: "Frozen", agreed: "20000" })));
    ok(await recordPayment(paymentInput(id, "10000")));
    ok(await settleProject({ projectId: id, notes: "First half" }));
    const project = await db.project.findUniqueOrThrow({ where: { id }, include: { allocations: { include: { partner: true } } } });
    const defaults = projectDefaults(await getProfitRules(), [world.partner1, world.partner2], project);
    ok(await updateProject({ ...(defaults as unknown as Parameters<typeof updateProject>[0]), share1: "70", confirmed: true }));
    ok(await recordPayment(paymentInput(id, "10000", { type: "FINAL_PAYMENT", confirmed: true })));
    const now = await position(id);
    // 5,000 fixed by the settlement plus 70% of the new 10,000.
    expect(now.allocated.get(world.partner1)).toBe(12_000n * RUPEE);
    expect(now.allocated.get(world.partner2)).toBe(8_000n * RUPEE);
  });

  it("splits hardware by its own ratio when the project says so", async () => {
    const { id } = ok(await createProject(projectInput({ name: "Robot arm", category: "HARDWARE", agreed: "40000", share1: "50", hardwareCostRule: "SEPARATE_RATIO", hardwareShare1: "25" })));
    ok(await recordPayment(paymentInput(id, "40000")));
    ok(await recordExpense(expenseInput(id, "8000", { category: "COMPONENTS" })));
    const now = await position(id);
    expect(now.allocated.get(world.partner1)).toBe(18_000n * RUPEE);
    expect(now.allocated.get(world.partner2)).toBe(14_000n * RUPEE);
  });

  it("pays a partner back for what they spent themselves, separately from profit", async () => {
    const { id } = ok(await createProject(projectInput({ name: "Personal spend" })));
    const start = await partner(world.partner2);
    const cash = (await totals()).cash;
    ok(await recordExpense(expenseInput(id, "1200", { paidByPartnerId: world.partner2 })));
    expect((await totals()).cash).toBe(cash);
    expect((await partner(world.partner2)).reimbursementDue - start.reimbursementDue).toBe(1200n * RUPEE);
    expect(fails(await recordWithdrawal(withdrawalInput(world.partner2, "1200.01", { kind: "REIMBURSEMENT" }))).code).toBe("INVALID");
    const paid = ok(await recordWithdrawal(withdrawalInput(world.partner2, "1200", { kind: "REIMBURSEMENT" })));
    expect((await partner(world.partner2)).reimbursementDue).toBe(start.reimbursementDue);
    expect((await partner(world.partner2)).withdrawn).toBe(start.withdrawn);
    expect((await totals()).cash).toBe(cash - 1200n * RUPEE);
    ok(await reverseWithdrawal({ id: paid.id, reason: "Not paid after all", idempotencyKey: key() }));
    expect((await totals()).cash).toBe(cash);
  });

  it("asks before a partner takes more than they have earned", async () => {
    const pending = (await partner(world.partner1)).pending;
    const more = withdrawalInput(world.partner1, String(pending / 100n + 1n));
    expect(fails(await recordWithdrawal(more)).code).toBe("CONFIRM");
  });
});

describe("The ledger", () => {
  it("adds up to the money in the business", async () => {
    const { _sum } = await db.financialTransaction.aggregate({ where: { affectsCash: true }, _sum: { amountPaise: true } });
    expect(_sum.amountPaise).toBe((await totals()).cash);
  });

  it("cannot be edited, deleted or emptied, even straight in the database", async () => {
    const payment = await db.payment.findFirstOrThrow();
    await expect(db.payment.update({ where: { id: payment.id }, data: { amountPaise: 1n } })).rejects.toThrow();
    await expect(db.payment.delete({ where: { id: payment.id } })).rejects.toThrow();
    await expect(db.financialTransaction.deleteMany()).rejects.toThrow();
    await expect(db.expense.updateMany({ data: { description: "changed" } })).rejects.toThrow();
    await expect(db.partnerSettlementLine.updateMany({ data: { amountPaise: 0n } })).rejects.toThrow();
    await expect(db.activityLog.deleteMany()).rejects.toThrow();
    await expect(db.$executeRawUnsafe('truncate "FinancialTransaction" cascade')).rejects.toThrow();
    expect(await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).toEqual(payment);
  });

  it("a project with money on it can be archived but its row cannot be removed", async () => {
    const project = await db.project.findFirstOrThrow({ where: { payments: { some: {} } } });
    await expect(db.project.delete({ where: { id: project.id } })).rejects.toThrow();
    const before = await totals();
    ok(await archiveProject({ id: project.id, archived: true }));
    expect((await totals()).collected).toBe(before.collected);
  });

  it("every payment names who recorded it", async () => {
    expect(await db.activityLog.count({ where: { action: "payment.recorded", userId: world.owner } })).toBe(await db.payment.count({ where: { reversalOfId: null, type: { not: "REFUND" } } }));
  });
});
