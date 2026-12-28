import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Details, Money, Notice, PageHeader, Panel, Tag, TextLink } from "@/components/common";
import { DocumentsPanel } from "@/components/documents/panel";
import { ReverseDialog } from "@/components/finance/dialogs";
import { formatDay, formatTimestamp } from "@/lib/dates";
import { code, EXPENSE_CATEGORY, PAYMENT_METHOD } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Expense" };

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("finance.view");
  const { id } = await params;
  const expense = await db.expense.findUnique({ where: { id }, include: { project: { select: { id: true, name: true, clientId: true } }, paidByPartner: true, user: { select: { name: true } }, reversal: true, reversalOf: true, shares: { include: { partner: true } } } });
  if (!expense) notFound();
  const number = code("expense", expense.number);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={expense.description}
        back={{ href: "/expenses", label: "Expenses" }}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{number}</span>
            <Tag>{EXPENSE_CATEGORY[expense.category]}</Tag>
          </>
        }
      >
        {!expense.reversal && !expense.reversalOf && <ReverseDialog kind="expense" id={id} what={number} size="default" />}
      </PageHeader>
      {(expense.reversal || expense.reversalOf) && (
        <Notice tone="warning" className="mb-5">
          {expense.reversal ? "This expense was reversed by " : "This entry reverses "}
          <TextLink href={`/expenses/${(expense.reversal ?? expense.reversalOf)!.id}`} className="text-foreground">
            {code("expense", (expense.reversal ?? expense.reversalOf)!.number)}
          </TextLink>
          .
        </Notice>
      )}
      <div className="flex flex-col gap-5">
        <Panel>
          <Details
            columns={3}
            items={[
              { label: "Amount", value: <Money value={expense.amountPaise} className="text-lg font-semibold" /> },
              { label: "Date", value: formatDay(expense.spentOn) },
              { label: "Project", value: expense.project ? <TextLink href={`/projects/${expense.project.id}?tab=finance`}>{expense.project.name}</TextLink> : "General business expense" },
              { label: "Paid from", value: expense.paidByPartner ? `${expense.paidByPartner.name}'s own money` : "Business money" },
              { label: "Method", value: PAYMENT_METHOD[expense.method] },
              { label: "Reference", value: expense.reference },
              { label: "Recorded by", value: `${expense.user.name}, ${formatTimestamp(expense.createdAt)}` },
              ...expense.shares.map((share) => ({ label: `Charged to ${share.partner.name}`, value: <Money value={share.amountPaise} /> })),
              { label: "Notes", value: expense.notes, full: true },
            ]}
          />
        </Panel>
        <Panel title="Receipt">
          <DocumentsPanel where={{ expenseId: id }} links={{ expenseId: id, projectId: expense.project?.id, clientId: expense.project?.clientId }} category="RECEIPT" emptyText="Attach a photo or PDF of the bill." />
        </Panel>
      </div>
    </div>
  );
}
