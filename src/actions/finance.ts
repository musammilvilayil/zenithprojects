"use server";

import { commissionAdjustmentSchema, commissionApprovalSchema, commissionCancelSchema, commissionPaymentSchema, expenseSchema, paymentSchema, reversalSchema, settlementSchema, withdrawalSchema } from "@/lib/schemas/finance";
import { action } from "@/server/action";
import { adjustCommission as adjust, approveCommission as approve, cancelCommission as cancel } from "@/server/finance/commission";
import * as record from "@/server/finance/record";

export const recordPayment = action("finance.record", paymentSchema, (input, user) => record.recordPayment(input, user.id));
export const reversePayment = action("finance.record", reversalSchema, (input, user) => record.reversePayment(input, user.id));
export const recordExpense = action("finance.record", expenseSchema, (input, user) => record.recordExpense(input, user.id));
export const reverseExpense = action("finance.record", reversalSchema, (input, user) => record.reverseExpense(input, user.id));
export const approveCommission = action("finance.record", commissionApprovalSchema, (input, user) => approve(input, user.id));
export const adjustCommission = action("finance.record", commissionAdjustmentSchema, (input, user) => adjust(input, user.id));
export const cancelCommission = action("finance.record", commissionCancelSchema, (input, user) => cancel(input, user.id));
export const payCommission = action("finance.record", commissionPaymentSchema, (input, user) => record.payCommission(input, user.id));
export const reverseCommissionPayment = action("finance.record", reversalSchema, (input, user) => record.reverseCommissionPayment(input, user.id));
export const recordWithdrawal = action("finance.settle", withdrawalSchema, (input, user) => record.recordWithdrawal(input, user.id));
export const reverseWithdrawal = action("finance.settle", reversalSchema, (input, user) => record.reverseWithdrawal(input, user.id));
export const settleProject = action("finance.settle", settlementSchema, (input, user) => record.settleProject(input, user.id));
