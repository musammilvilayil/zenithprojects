-- Financial records and the audit trail can be added to, never changed or removed.
-- Mistakes are corrected with a reversal row. The database enforces this, so no
-- code path, script or console query can quietly rewrite history.

CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY: % rows cannot be changed or deleted. Record a reversal instead.', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'Payment', 'Expense', 'ExpenseShare', 'CommissionAdjustment', 'CommissionApproval', 'CommissionPayment',
    'PartnerWithdrawal', 'PartnerSettlement', 'PartnerSettlementLine', 'FinancialTransaction', 'ActivityLog'
  ] LOOP
    EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION reject_change()', table_name);
    EXECUTE format('CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_change()', table_name);
  END LOOP;
END;
$$;

-- Amounts of zero carry no meaning in the ledger.
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_not_zero" CHECK ("amountPaise" <> 0);
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_amount_not_zero" CHECK ("amountPaise" <> 0);
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_amount_not_zero" CHECK ("amountPaise" <> 0);
ALTER TABLE "PartnerWithdrawal" ADD CONSTRAINT "PartnerWithdrawal_amount_not_zero" CHECK ("amountPaise" <> 0);

-- A ledger row points at exactly one source record, of the matching type.
ALTER TABLE "FinancialTransaction" ADD CONSTRAINT "FinancialTransaction_one_source" CHECK (
  num_nonnulls("paymentId", "expenseId", "commissionPaymentId", "withdrawalId") = 1
  AND ("type" <> 'PAYMENT' OR "paymentId" IS NOT NULL)
  AND ("type" <> 'EXPENSE' OR "expenseId" IS NOT NULL)
  AND ("type" <> 'COMMISSION_PAYMENT' OR "commissionPaymentId" IS NOT NULL)
  AND ("type" <> 'PARTNER_WITHDRAWAL' OR "withdrawalId" IS NOT NULL)
);

ALTER TABLE "Project" ADD CONSTRAINT "Project_progress_range" CHECK ("progress" BETWEEN 0 AND 100);
ALTER TABLE "Project" ADD CONSTRAINT "Project_agreed_not_negative" CHECK ("agreedPaise" >= 0);
ALTER TABLE "ProjectPartnerAllocation" ADD CONSTRAINT "ProjectPartnerAllocation_share_range" CHECK ("shareBps" BETWEEN 0 AND 10000 AND "hardwareBps" BETWEEN 0 AND 10000);
