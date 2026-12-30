"use client";

import { Ellipsis, Undo2 } from "lucide-react";
import { useState } from "react";
import { adjustCommission, approveCommission, cancelCommission, payCommission, recordExpense, recordPayment, recordWithdrawal, reverseCommissionPayment, reverseExpense, reversePayment, reverseWithdrawal, settleProject } from "@/actions/finance";
import { addInstallment } from "@/actions/projects";
import { AutoForm, newKey, type FieldGroup, type Values } from "@/components/form/auto-form";
import { ActionButton, FormDialog } from "@/components/form/dialogs";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { today } from "@/lib/dates";
import { EXPENSE_CATEGORY, options, PAYMENT_METHOD, PAYMENT_TYPE, WITHDRAWAL_KIND, type Option } from "@/lib/labels";
import { commissionAdjustmentSchema, commissionCancelSchema, commissionPaymentSchema, expenseSchema, installmentSchema, paymentSchema, reversalSchema, settlementSchema, withdrawalSchema } from "@/lib/schemas/finance";

const how: FieldGroup["fields"] = [
  { name: "method", label: "Method", type: "select", options: options(PAYMENT_METHOD) },
  { name: "reference", label: "Reference number", placeholder: "UPI or bank reference", hint: "Used to spot the same payment entered twice." },
  { name: "notes", label: "Notes", full: true },
];

type Project = { id: string; name: string } | null;

const paymentDefaults = (project: Project, type = "ADVANCE", amount = ""): Values => ({ projectId: project?.id ?? "", type, label: "", amount, paidOn: today(), method: "UPI", reference: "", notes: "", idempotencyKey: newKey() });

const paymentGroups = (withProject: boolean): FieldGroup[] => [
  {
    fields: [
      ...(withProject ? [{ name: "projectId", label: "Project", type: "combo", source: "projects", required: true, full: true } as const] : []),
      { name: "type", label: "Payment type", type: "select", options: options(PAYMENT_TYPE), hint: (values) => values.type === "REFUND" && "Money paid back to the client. It lowers what was collected." },
      { name: "amount", label: "Amount", type: "money", required: true },
      { name: "label", label: "Instalment name", show: (values) => values.type === "CUSTOM_INSTALLMENT", required: true, full: true },
      { name: "paidOn", label: "Date", type: "date", required: true },
      ...how,
    ],
  },
];

export function PaymentForm({ project, type, amount }: { project: Project; type?: string; amount?: string }) {
  return (
    <AutoForm
      schema={paymentSchema}
      action={recordPayment}
      defaults={() => paymentDefaults(project, type, amount)}
      labels={project ? { [project.id]: project.name } : {}}
      groups={paymentGroups(true)}
      submitLabel="Record payment"
      successMessage="Payment recorded"
      redirectTo={() => (project ? `/projects/${project.id}?tab=finance` : "/finance/payments")}
    />
  );
}

/** Opened by its own button, or by whatever renders it when `onClose` is set. */
export function PaymentDialog({ project, type, amount, label = "Record payment", variant = "default", title = "Record a payment", onClose, onSaved }: { project: { id: string; name: string }; type?: string; amount?: string; label?: string; variant?: "default" | "outline" | "ghost"; title?: string; onClose?: () => void; onSaved?: () => void }) {
  return (
    <FormDialog
      title={title}
      description={project.name}
      {...(onClose
        ? { open: true, onOpenChange: (open: boolean) => !open && onClose() }
        : {
            trigger: (
              <Button size="sm" variant={variant}>
                {label}
              </Button>
            ),
          })}
      onSuccess={onSaved}
      schema={paymentSchema}
      action={recordPayment}
      defaults={() => paymentDefaults(project, type, amount)}
      groups={paymentGroups(false)}
      submitLabel="Record payment"
      successMessage="Payment recorded"
    />
  );
}

const expenseDefaults = (project: Project): Values => ({ projectId: project?.id ?? "", category: "MISCELLANEOUS", description: "", amount: "", spentOn: today(), paidByPartnerId: "", method: "UPI", reference: "", notes: "", idempotencyKey: newKey() });

const expenseGroups = (partners: Option[], withProject: boolean): FieldGroup[] => [
  {
    fields: [
      ...(withProject ? [{ name: "projectId", label: "Project", type: "combo", source: "projects", placeholder: "None: a general business expense", full: true, hint: "Project expenses lower that project's profit. General ones do not." } as const] : []),
      { name: "description", label: "What was bought", required: true, full: true },
      { name: "category", label: "Category", type: "select", options: options(EXPENSE_CATEGORY) },
      { name: "amount", label: "Amount", type: "money", required: true },
      { name: "spentOn", label: "Date", type: "date", required: true },
      { name: "paidByPartnerId", label: "Paid from", type: "select", options: partners.map((item) => ({ value: item.value, label: `${item.label}'s own money` })), emptyOption: "Business money", hint: (values) => !!values.paidByPartnerId && "The business will owe this partner a reimbursement." },
      ...how,
    ],
  },
];

export function ExpenseForm({ project, partners }: { project: Project; partners: Option[] }) {
  return (
    <AutoForm
      schema={expenseSchema}
      action={recordExpense}
      defaults={() => expenseDefaults(project)}
      labels={project ? { [project.id]: project.name } : {}}
      groups={expenseGroups(partners, true)}
      submitLabel="Record expense"
      successMessage="Expense recorded. You can add the receipt now"
      redirectTo={(data: { id: string }) => `/expenses/${data.id}`}
    />
  );
}

export function ExpenseDialog({ project, partners }: { project: { id: string; name: string }; partners: Option[] }) {
  return (
    <FormDialog
      title="Record an expense"
      description={project.name}
      trigger={
        <Button size="sm" variant="outline">
          Record expense
        </Button>
      }
      schema={expenseSchema}
      action={recordExpense}
      defaults={() => expenseDefaults(project)}
      groups={expenseGroups(partners, false)}
      submitLabel="Record expense"
      successMessage="Expense recorded"
    />
  );
}

const REVERSALS = { payment: reversePayment, expense: reverseExpense, commission: reverseCommissionPayment, withdrawal: reverseWithdrawal };

/** Money records are never edited or deleted. A mistake is cancelled out by an opposite entry. */
export function ReverseDialog({ kind, id, what, label = "Reverse", size = "sm" }: { kind: keyof typeof REVERSALS; id: string; what: string; label?: string; size?: "sm" | "default" }) {
  return (
    <FormDialog
      title={`Reverse ${what}?`}
      description="The original entry stays in the ledger and an opposite entry cancels it out. Then record the correct one."
      trigger={
        <Button size={size} variant={size === "sm" ? "ghost" : "outline"}>
          <Undo2 aria-hidden /> {label}
        </Button>
      }
      schema={reversalSchema}
      action={REVERSALS[kind]}
      defaults={() => ({ id, reason: "", idempotencyKey: newKey() })}
      groups={[{ fields: [{ name: "reason", label: "Reason", required: true, full: true, placeholder: "Entered twice, wrong amount" }] }]}
      submitLabel="Reverse entry"
      successMessage="Entry reversed"
      destructive
    />
  );
}

export interface CommissionInfo {
  id: string;
  referral: string;
  project: string;
  cancelled: boolean;
  /** Formatted amounts, or null when there is nothing to do. */
  awaiting: string | null;
  payable: string | null;
  payableInput: string;
}

export function CommissionActions({ commission }: { commission: CommissionInfo }) {
  const [dialog, setDialog] = useState<"adjust" | "cancel" | null>(null);
  const { id, referral, project } = commission;
  if (commission.cancelled) return null;
  return (
    <div className="flex items-center gap-1 md:justify-end">
      {commission.awaiting && (
        <ActionButton
          size="sm"
          variant="outline"
          action={approveCommission}
          input={{ commissionId: id, note: null }}
          successMessage="Commission approved"
          confirm={{ title: `Approve ${commission.awaiting} for ${referral}?`, description: `Approved commission is taken off the profit of ${project} before it is split between the partners.`, label: "Approve" }}
        >
          Approve
        </ActionButton>
      )}
      {commission.payable && (
        <FormDialog
          title={`Pay ${referral}`}
          description={`${commission.payable} is approved and not yet paid for ${project}. This records a payment you have already made.`}
          trigger={<Button size="sm">Record payout</Button>}
          schema={commissionPaymentSchema}
          action={payCommission}
          defaults={() => ({ commissionId: id, amount: commission.payableInput, paidOn: today(), method: "UPI", reference: "", notes: "", idempotencyKey: newKey() })}
          groups={[{ fields: [{ name: "amount", label: "Amount paid", type: "money", required: true }, { name: "paidOn", label: "Date", type: "date", required: true }, ...how] }]}
          submitLabel="Record payout"
          successMessage="Commission payment recorded"
        />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${referral}'s commission on ${project}`}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog("adjust")}>Adjust amount</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setDialog("cancel")}>
            Cancel commission
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === "adjust" && (
        <FormDialog
          open
          onOpenChange={() => setDialog(null)}
          title="Adjust this commission"
          description={`${referral}, ${project}. The change is kept in the activity log and needs approval.`}
          schema={commissionAdjustmentSchema}
          action={adjustCommission}
          defaults={{ commissionId: id, amount: "", reason: "" }}
          groups={[{ fields: [{ name: "amount", label: "Change by", type: "money", required: true, hint: "Use a minus sign to reduce it, for example -500." }, { name: "reason", label: "Reason", required: true, full: true }] }]}
          submitLabel="Save adjustment"
          successMessage="Commission adjusted"
        />
      )}
      {dialog === "cancel" && (
        <FormDialog
          open
          onOpenChange={() => setDialog(null)}
          title="Cancel this commission?"
          description={`${referral} earns nothing more from ${project}. Payments already made stay on record.`}
          schema={commissionCancelSchema}
          action={cancelCommission}
          defaults={{ commissionId: id, reason: "" }}
          groups={[{ fields: [{ name: "reason", label: "Reason", required: true, full: true }] }]}
          submitLabel="Cancel commission"
          successMessage="Commission cancelled"
          destructive
        />
      )}
    </div>
  );
}

export function WithdrawalDialog({ partner, pending, reimbursement }: { partner: { id: string; name: string }; pending: string; reimbursement: string }) {
  return (
    <FormDialog
      title={`Withdrawal by ${partner.name}`}
      description="Records money already taken out. It is not a project expense."
      trigger={<Button size="sm">Record withdrawal</Button>}
      schema={withdrawalSchema}
      action={recordWithdrawal}
      defaults={() => ({ partnerId: partner.id, kind: "PROFIT", amount: "", withdrawnOn: today(), method: "BANK_TRANSFER", reference: "", notes: "", idempotencyKey: newKey() })}
      groups={[
        {
          fields: [
            { name: "kind", label: "What for", type: "select", options: options(WITHDRAWAL_KIND), full: true, hint: (values) => (values.kind === "REIMBURSEMENT" ? `Owed for expenses paid personally: ${reimbursement}` : `Profit not yet withdrawn: ${pending}`) },
            { name: "amount", label: "Amount", type: "money", required: true },
            { name: "withdrawnOn", label: "Date", type: "date", required: true },
            ...how,
          ],
        },
      ]}
      submitLabel="Record withdrawal"
      successMessage="Withdrawal recorded"
    />
  );
}

export function SettleDialog({ project, lines, total }: { project: { id: string; name: string }; lines: { name: string; amount: string }[]; total: string }) {
  return (
    <FormDialog
      title="Settle the profit split"
      description={project.name}
      trigger={
        <Button size="sm" variant="outline">
          Settle split
        </Button>
      }
      schema={settlementSchema}
      action={settleProject}
      defaults={{ projectId: project.id, notes: "" }}
      groups={[{ fields: [{ name: "notes", label: "Notes", full: true }] }]}
      submitLabel="Settle split"
      successMessage="Profit split settled"
    >
      <div className="rounded-lg bg-elevated p-3 text-sm">
        <p>{total} is not settled yet. Settling fixes each partner&apos;s share of it, so later changes to the split cannot alter it.</p>
        <dl className="mt-2 space-y-1">
          {lines.map((line) => (
            <div key={line.name} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{line.name}</dt>
              <dd className="tnum">{line.amount}</dd>
            </div>
          ))}
        </dl>
      </div>
    </FormDialog>
  );
}

export function InstallmentDialog({ projectId, amount }: { projectId: string; amount: string }) {
  return (
    <FormDialog
      title="Plan an instalment"
      description="A plan only. Record the payment when the money arrives."
      trigger={
        <Button size="sm" variant="outline">
          Plan instalment
        </Button>
      }
      schema={installmentSchema}
      action={addInstallment}
      defaults={{ projectId, type: "ADVANCE", label: "", amount, dueOn: "" }}
      groups={[
        {
          fields: [
            { name: "type", label: "Instalment", type: "select", options: options(PAYMENT_TYPE).filter((item) => item.value !== "REFUND") },
            { name: "amount", label: "Amount", type: "money", required: true },
            { name: "label", label: "Name", show: (values) => values.type === "CUSTOM_INSTALLMENT", full: true },
            { name: "dueOn", label: "Due on", type: "date" },
          ],
        },
      ]}
      submitLabel="Save instalment"
      successMessage="Instalment planned"
    />
  );
}
