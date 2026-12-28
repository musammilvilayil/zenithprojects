import { EmptyState, Money, Tag, TextLink } from "@/components/common";
import { DataTable, RowActions } from "@/components/data-table";
import { CommissionActions } from "@/components/finance/dialogs";
import type { Prisma } from "@/generated/prisma/client";
import { code, COMMISSION_STATUS, COMMISSION_STATUS_TONE } from "@/lib/labels";
import { formatMoney, toRupeeInput } from "@/lib/money";
import type { CommissionPosition } from "@/server/finance/engine";
import { describeRule } from "@/server/finance/commission";

export const commissionInclude = { project: { select: { id: true, number: true, name: true } }, referral: { select: { id: true, name: true } } } satisfies Prisma.ProjectCommissionInclude;
type Row = Prisma.ProjectCommissionGetPayload<{ include: typeof commissionInclude }>;

/** Commissions with their saved rule and amounts. `hide` drops the column the page is already about. */
export function CommissionTable({ rows, positions, hide, empty }: { rows: Row[]; positions: Map<string, CommissionPosition>; hide?: "project" | "referral"; empty: string }) {
  const at = (row: Row) => positions.get(row.id)!;
  return (
    <DataTable
      caption="Commissions"
      rows={rows}
      rowKey={(row) => row.id}
      muted={(row) => row.status === "CANCELLED"}
      empty={<EmptyState title="No commissions here">{empty}</EmptyState>}
      columns={[
        ...(hide === "project"
          ? []
          : [{ key: "project", header: "Project", mobile: "title" as const, cell: (row: Row) => <TextLink href={`/projects/${row.project.id}?tab=finance`} className="relative z-10">{`${code("project", row.project.number)} ${row.project.name}`}</TextLink> }]),
        ...(hide === "referral" ? [] : [{ key: "referral", header: "Referral person", ...(hide === "project" ? { mobile: "title" as const } : {}), cell: (row: Row) => <TextLink href={`/referrals/${row.referral.id}`} className="relative z-10">{row.referral.name}</TextLink> }]),
        { key: "rule", header: "Rule saved with the project", cell: (row) => describeRule(row) },
        { key: "status", header: "Status", cell: (row) => <Tag tone={COMMISSION_STATUS_TONE[row.status]}>{COMMISSION_STATUS[row.status]}</Tag> },
        { key: "earned", header: "Earned", align: "right", cell: (row) => <Money value={at(row).earned} /> },
        { key: "approved", header: "Approved", align: "right", cell: (row) => <Money value={at(row).approved} /> },
        { key: "paid", header: "Paid", align: "right", cell: (row) => <Money value={at(row).paid} /> },
        { key: "outstanding", header: "Outstanding", align: "right", cell: (row) => <Money value={at(row).outstanding} /> },
        {
          key: "actions",
          header: "Actions",
          align: "right",
          cell: (row) => {
            const { awaitingApproval, payable } = at(row);
            return (
              <RowActions>
                <CommissionActions
                  commission={{
                    id: row.id,
                    referral: row.referral.name,
                    project: row.project.name,
                    cancelled: row.status === "CANCELLED",
                    awaiting: awaitingApproval === 0n ? null : formatMoney(awaitingApproval),
                    payable: payable > 0n ? formatMoney(payable) : null,
                    payableInput: toRupeeInput(payable),
                  }}
                />
              </RowActions>
            );
          },
        },
      ]}
    />
  );
}
