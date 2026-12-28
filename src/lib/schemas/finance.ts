import { z } from "zod";
import { EXPENSE_CATEGORY, HARDWARE_RULE, keys, PAYMENT_METHOD, PAYMENT_TYPE, WITHDRAWAL_KIND } from "../labels";
import { confirmed, id, idempotencyKey, money, optionalDay, optionalId, optionalText, pastDay, percent, signedMoney, text } from "./fields";

const recorded = {
  method: z.enum(keys(PAYMENT_METHOD)),
  reference: optionalText(120),
  notes: optionalText(1000),
  idempotencyKey,
  confirmed,
};

export const paymentSchema = z
  .object({
    projectId: id("a project"),
    type: z.enum(keys(PAYMENT_TYPE)),
    label: optionalText(80),
    amount: money("the amount received"),
    paidOn: pastDay("the payment date"),
    ...recorded,
  })
  .superRefine((value, ctx) => {
    if (value.type === "CUSTOM_INSTALLMENT" && !value.label) ctx.addIssue({ code: "custom", path: ["label"], message: "Name this instalment" });
  });
export type PaymentInput = z.output<typeof paymentSchema>;

export const expenseSchema = z.object({
  projectId: optionalId,
  category: z.enum(keys(EXPENSE_CATEGORY)),
  description: text("what was bought", 300),
  amount: money("the amount spent"),
  spentOn: pastDay("the expense date"),
  paidByPartnerId: optionalId,
  ...recorded,
});
export type ExpenseInput = z.output<typeof expenseSchema>;

export const withdrawalSchema = z.object({
  partnerId: id("a partner"),
  kind: z.enum(keys(WITHDRAWAL_KIND)),
  amount: money("the amount"),
  withdrawnOn: pastDay("the date"),
  ...recorded,
});
export type WithdrawalInput = z.output<typeof withdrawalSchema>;

export const commissionPaymentSchema = z.object({
  commissionId: id("a commission"),
  amount: money("the amount paid"),
  paidOn: pastDay("the payment date"),
  ...recorded,
});
export type CommissionPaymentInput = z.output<typeof commissionPaymentSchema>;

export const reversalSchema = z.object({ id: id("a transaction"), reason: text("why this is being reversed", 500), idempotencyKey });

export const commissionApprovalSchema = z.object({ commissionId: id("a commission"), note: optionalText(300) });
export const commissionAdjustmentSchema = z.object({ commissionId: id("a commission"), amount: signedMoney, reason: text("a reason", 300) });
export const commissionCancelSchema = z.object({ commissionId: id("a commission"), reason: text("a reason", 300) });

export const settlementSchema = z.object({ projectId: id("a project"), notes: optionalText(500) });

export const installmentSchema = z.object({
  projectId: id("a project"),
  type: z.enum(keys(PAYMENT_TYPE)).refine((value) => value !== "REFUND", "Choose an instalment type"),
  label: optionalText(80),
  amount: money("the instalment amount"),
  dueOn: optionalDay,
});

export const profitRulesFormSchema = z.object({
  softwareShare: percent,
  hardwareShare: percent,
  hardwareCostRule: z.enum(keys(HARDWARE_RULE)),
  hardwareCostShare: percent,
  chargeOverheads: z.boolean(),
});
