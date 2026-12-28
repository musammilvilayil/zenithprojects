import { EmptyState, Money, Tag, TextLink } from "@/components/common";
import { DataTable } from "@/components/data-table";
import type { Prisma } from "@/generated/prisma/client";
import { formatDay } from "@/lib/dates";
import { code, PAYMENT_METHOD, TRANSACTION_TYPE } from "@/lib/labels";

export const ledgerInclude = { project: { select: { id: true, number: true, name: true } }, user: { select: { name: true } } } satisfies Prisma.FinancialTransactionInclude;
export type LedgerRow = Prisma.FinancialTransactionGetPayload<{ include: typeof ledgerInclude }>;

export function LedgerTable({ rows, empty }: { rows: LedgerRow[]; empty: string }) {
  return (
    <DataTable
      caption="Transactions"
      rows={rows}
      rowKey={(row) => row.id}
      empty={<EmptyState title="No transactions in this period">{empty}</EmptyState>}
      columns={[
        { key: "description", header: "Transaction", mobile: "title", cell: (row) => row.description },
        { key: "code", header: "Number", mobile: "hidden", cell: (row) => <span className="text-muted-foreground">{code("transaction", row.number)}</span> },
        { key: "date", header: "Date", cell: (row) => <span className="whitespace-nowrap">{formatDay(row.occurredOn)}</span> },
        {
          key: "type",
          header: "Type",
          cell: (row) => (
            <span className="flex flex-wrap gap-1">
              <Tag tone={row.type === "PAYMENT" ? "success" : "neutral"}>{TRANSACTION_TYPE[row.type]}</Tag>
              {row.isReversal && <Tag tone="warning">Reversal</Tag>}
              {!row.affectsCash && <Tag tone="info">Paid by partner</Tag>}
            </span>
          ),
        },
        { key: "project", header: "Project", cell: (row) => (row.project ? <TextLink href={`/projects/${row.project.id}?tab=finance`}>{code("project", row.project.number)}</TextLink> : <span className="text-faint">—</span>) },
        { key: "method", header: "Method", mobile: "hidden", cell: (row) => [PAYMENT_METHOD[row.method], row.reference].filter(Boolean).join(", ") },
        { key: "by", header: "Recorded by", mobile: "hidden", cell: (row) => row.user.name },
        { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} signed /> },
      ]}
    />
  );
}
