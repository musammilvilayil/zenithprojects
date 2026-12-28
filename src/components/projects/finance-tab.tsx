import { EmptyState, Money, Notice, Panel, Tag, TextLink } from "@/components/common";
import { DataTable, RowActions } from "@/components/data-table";
import { commissionInclude, CommissionTable } from "@/components/finance/commissions";
import { ExpenseDialog, InstallmentDialog, PaymentDialog, ReverseDialog, SettleDialog } from "@/components/finance/dialogs";
import { AddCommissionDialog, RemoveInstallment } from "@/components/projects/controls";
import { formatDay, relativeDay, toDay, today } from "@/lib/dates";
import { code, EXPENSE_CATEGORY, HARDWARE_RULE, PAYMENT_METHOD, PAYMENT_TYPE } from "@/lib/labels";
import { formatBps, formatMoney, sum, toRupeeInput } from "@/lib/money";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import type { Book, ProjectPosition } from "@/server/finance/engine";
import { splitProfit } from "@/server/finance/engine";
import { commissionPositions } from "@/server/finance/view";

const by = { reversal: { select: { id: true } }, user: { select: { name: true } } };

/** Money for one project. Every figure comes from the shared finance engine. */
export async function FinanceTab({ project, book, position }: { project: { id: string; name: string; hardwareCostRule: keyof typeof HARDWARE_RULE; status: string; referral: { id: string; name: string } | null }; book: Book; position: ProjectPosition }) {
  const where = { projectId: project.id };
  const [payments, expenses, installments, commissions, settlements, partners] = await Promise.all([
    db.payment.findMany({ where, orderBy: [{ paidOn: "desc" }, { number: "desc" }], include: by }),
    db.expense.findMany({ where, orderBy: [{ spentOn: "desc" }, { number: "desc" }], include: { ...by, paidByPartner: { select: { name: true } }, _count: { select: { receipts: true } } } }),
    db.paymentInstallment.findMany({ where, orderBy: [{ position: "asc" }, { dueOn: "asc" }] }),
    db.projectCommission.findMany({ where, orderBy: { createdAt: "asc" }, include: commissionInclude }),
    db.partnerSettlement.findMany({ where, orderBy: { number: "desc" }, include: { lines: { include: { partner: true }, orderBy: { partner: { position: "asc" } } }, user: { select: { name: true } } } }),
    partnerOptions(),
  ]);
  const { costs } = position;
  const shares = book.projects.get(project.id)!.shares;
  const live = splitProfit(position.unsettled, project.hardwareCostRule, shares);
  const name = (id: string) => partners.find((item) => item.value === id)?.label ?? "Partner";
  // Money received fills the planned instalments in order.
  const now = today();
  const plan = installments.map((item, index) => {
    const left = costs.collected - sum(installments.slice(0, index).map((earlier) => earlier.amountPaise));
    const covered = left >= item.amountPaise ? item.amountPaise : left > 0n ? left : 0n;
    return { ...item, covered, title: item.label ?? PAYMENT_TYPE[item.type], due: item.dueOn ? toDay(item.dueOn) : null };
  });
  const lines: { label: string; value: bigint; strong?: boolean; minus?: boolean }[] = [
    { label: "Collected from the client", value: costs.collected },
    { label: "Hardware costs", value: costs.hardwareCost, minus: true },
    { label: "Other project expenses", value: costs.otherExpense, minus: true },
    { label: "Approved referral commission", value: costs.commission, minus: true },
    { label: "Other approved costs", value: costs.otherCost, minus: true },
    { label: "Profit to share", value: position.distributable, strong: true },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="How the profit is worked out" description="Only money actually received counts.">
          <dl className="text-sm">
            {lines.map((line) => (
              <div key={line.label} className={line.strong ? "mt-1 flex justify-between gap-4 border-t pt-2.5 font-semibold" : "flex justify-between gap-4 py-1"}>
                <dt className={line.strong ? undefined : "text-muted-foreground"}>{line.label}</dt>
                <dd>{line.minus && line.value !== 0n ? <Money value={-line.value} /> : <Money value={line.value} signed />}</dd>
              </div>
            ))}
          </dl>
          {position.commission.awaitingApproval > 0n && (
            <Notice tone="warning" className="mt-4">
              {formatMoney(position.commission.awaitingApproval)} of commission is waiting for approval. It is not deducted until it is approved.
            </Notice>
          )}
        </Panel>
        <Panel
          title="Partner shares"
          description={`Hardware: ${HARDWARE_RULE[project.hardwareCostRule].toLowerCase()}`}
          action={(position.unsettledProfit > 0n || (position.unsettledProfit < 0n && position.settledProfit !== 0n)) && <SettleDialog project={project} total={formatMoney(position.unsettledProfit)} lines={shares.map((share) => ({ name: name(share.partnerId), amount: formatMoney(live.get(share.partnerId) ?? 0n) }))} />}
        >
          <ul className="divide-y">
            {shares.map((share) => (
              <li key={share.partnerId} className="flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                <div>
                  <p className="text-sm font-medium">{name(share.partnerId)}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatBps(share.shareBps)} of profit
                    {project.hardwareCostRule === "SEPARATE_RATIO" && `, ${formatBps(share.hardwareBps)} of hardware costs`}
                  </p>
                </div>
                <div className="text-right">
                  <Money value={position.allocated.get(share.partnerId) ?? 0n} signed className="text-sm font-semibold" />
                  <p className="text-xs text-muted-foreground">
                    <Money value={position.settledByPartner.get(share.partnerId) ?? 0n} /> settled
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Section title="Payments" action={project.status !== "CANCELLED" || costs.collected > 0n ? <PaymentDialog project={project} amount={position.outstanding > 0n ? toRupeeInput(position.outstanding) : ""} type={payments.length ? "SECOND_INSTALLMENT" : "ADVANCE"} /> : null}>
        <DataTable
          caption="Payments"
          rows={payments}
          rowKey={(row) => row.id}
          muted={(row) => !!row.reversal || !!row.reversalOfId}
          empty={<EmptyState title="No payments yet">Record the advance when it arrives.</EmptyState>}
          columns={[
            { key: "code", header: "Payment", cell: (row) => code("payment", row.number), mobile: "title" },
            { key: "date", header: "Date", cell: (row) => formatDay(row.paidOn) },
            { key: "type", header: "Type", cell: (row) => row.label ?? PAYMENT_TYPE[row.type] },
            { key: "method", header: "Method", cell: (row) => [PAYMENT_METHOD[row.method], row.reference].filter(Boolean).join(", ") },
            { key: "by", header: "Recorded by", cell: (row) => row.user.name, mobile: "hidden" },
            { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} signed /> },
            { key: "actions", header: "Actions", align: "right", cell: (row) => <RowActions>{row.reversalOfId ? "Reversal" : row.reversal ? "Reversed" : <ReverseDialog kind="payment" id={row.id} what={code("payment", row.number)} />}</RowActions> },
          ]}
        />
      </Section>

      <Section title="Instalment plan" action={<InstallmentDialog projectId={project.id} amount="" />}>
        <DataTable
          caption="Instalment plan"
          rows={plan}
          rowKey={(row) => row.id}
          empty={<EmptyState title="No instalments planned">Plan them to get a reminder when a payment is overdue.</EmptyState>}
          columns={[
            { key: "title", header: "Instalment", cell: (row) => row.title, mobile: "title" },
            { key: "due", header: "Due", cell: (row) => (row.due ? <span className={row.covered < row.amountPaise && row.due < now ? "text-danger" : undefined}>{`${formatDay(row.due)} (${relativeDay(row.due, now)})`}</span> : "No date") },
            { key: "state", header: "Status", cell: (row) => (row.covered >= row.amountPaise ? <Tag tone="success">Received</Tag> : row.covered > 0n ? <Tag tone="accent">Partly received</Tag> : row.due && row.due < now ? <Tag tone="danger">Overdue</Tag> : <Tag>Expected</Tag>) },
            { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} /> },
            { key: "actions", header: "Actions", align: "right", cell: (row) => <RowActions><RemoveInstallment id={row.id} name={row.title} /></RowActions> },
          ]}
        />
      </Section>

      <Section title="Expenses" action={<ExpenseDialog project={project} partners={partners} />}>
        <DataTable
          caption="Expenses"
          rows={expenses}
          rowKey={(row) => row.id}
          href={(row) => `/expenses/${row.id}`}
          muted={(row) => !!row.reversal || !!row.reversalOfId}
          empty={<EmptyState title="No expenses yet">Components, hosting, printing and travel for this project go here.</EmptyState>}
          columns={[
            { key: "description", header: "Expense", cell: (row) => row.description, mobile: "title" },
            { key: "date", header: "Date", cell: (row) => formatDay(row.spentOn) },
            { key: "category", header: "Category", cell: (row) => EXPENSE_CATEGORY[row.category] },
            { key: "from", header: "Paid from", cell: (row) => (row.paidByPartner ? `${row.paidByPartner.name}'s money` : "Business money") },
            { key: "receipt", header: "Receipt", cell: (row) => (row._count.receipts ? "Attached" : <span className="text-faint">None</span>) },
            { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} /> },
          ]}
        />
      </Section>

      <Section title="Referral commission" action={!commissions.some((item) => item.referralId === project.referral?.id) || !project.referral ? <AddCommissionDialog projectId={project.id} referral={project.referral} /> : null}>
        <CommissionTable rows={commissions} positions={commissionPositions(book)} hide="project" empty={project.referral ? `No commission is set for ${project.referral.name}.` : "This project was not referred by anyone on record."} />
      </Section>

      <Section title="Settlement history">
        <DataTable
          caption="Settlement history"
          rows={settlements}
          rowKey={(row) => row.id}
          empty={<EmptyState title="Not settled yet">Settle the split once both partners agree the figures.</EmptyState>}
          columns={[
            { key: "code", header: "Settlement", cell: (row) => code("settlement", row.number), mobile: "title" },
            { key: "date", header: "Date", cell: (row) => formatDay(row.settledOn) },
            { key: "profit", header: "Profit settled", align: "right", cell: (row) => <Money value={row.distributablePaise} signed /> },
            ...shares.map((share) => ({ key: share.partnerId, header: name(share.partnerId), align: "right" as const, cell: (row: (typeof settlements)[number]) => <Money value={row.lines.find((line) => line.partnerId === share.partnerId)?.amountPaise ?? 0n} signed /> })),
            { key: "by", header: "Settled by", cell: (row) => row.user.name },
          ]}
        />
        <p className="mt-2 text-xs text-faint">
          Balances and withdrawals are on <TextLink href="/partners">Partner accounts</TextLink>.
        </p>
      </Section>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
