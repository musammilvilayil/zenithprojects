import type { Metadata } from "next";
import { CircleCheck } from "lucide-react";
import { EmptyState, Money, PageHeader, Stat, Tag } from "@/components/common";
import { DataTable, RowActions } from "@/components/data-table";
import { PaymentDialog } from "@/components/finance/dialogs";
import { FinanceTabs } from "@/components/finance/tabs";
import { Deadline } from "@/components/projects/list";
import { formatDay } from "@/lib/dates";
import { PROJECT_STATUS, PROJECT_STATUS_TONE } from "@/lib/labels";
import { sum, toRupeeInput } from "@/lib/money";
import { formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { getReceivables } from "@/server/finance/receivables";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "To collect" };

export default async function DuePage() {
  await requireUser("finance.view");
  const [rows, { deadlineWarningDays }] = await Promise.all([getReceivables(), getBusiness()]);
  return (
    <>
      <PageHeader title="Finance" description="Projects with money still to come, overdue instalments first." />
      <FinanceTabs active="due" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Still to collect" value={<Money value={sum(rows.map((row) => row.outstanding))} />} />
        <Stat label="Overdue instalments" value={<Money value={sum(rows.map((row) => row.overdue))} />} tone={rows.some((row) => row.overdue > 0n) ? "danger" : undefined} />
        <Stat label="Projects" value={rows.length} />
      </div>
      <DataTable
        caption="Projects with money to collect"
        rows={rows}
        rowKey={(row) => row.id}
        href={(row) => `/projects/${row.id}?tab=finance`}
        empty={<EmptyState icon={CircleCheck} title="Nothing to collect">Every project is fully paid, or none has an agreed amount yet.</EmptyState>}
        columns={[
          { key: "name", header: "Project", mobile: "title", cell: (row) => row.name },
          { key: "client", header: "Client", cell: (row) => [row.client, formatPhone(row.phone)].filter(Boolean).join(", ") },
          { key: "status", header: "Status", cell: (row) => <Tag tone={PROJECT_STATUS_TONE[row.status]}>{PROJECT_STATUS[row.status]}</Tag> },
          { key: "deadline", header: "Deadline", cell: (row) => <Deadline deadline={row.deadline} status={row.status} warnDays={deadlineWarningDays} /> },
          { key: "last", header: "Last payment", cell: (row) => (row.lastPaid ? formatDay(row.lastPaid) : "None yet") },
          { key: "agreed", header: "Agreed", align: "right", mobile: "hidden", cell: (row) => <Money value={row.agreed} /> },
          { key: "collected", header: "Collected", align: "right", cell: (row) => <Money value={row.collected} /> },
          { key: "overdue", header: "Overdue", align: "right", cell: (row) => (row.overdue > 0n ? <Money value={row.overdue} className="text-danger" /> : <span className="text-faint">—</span>) },
          { key: "outstanding", header: "Outstanding", align: "right", cell: (row) => <Money value={row.outstanding} className="font-semibold" /> },
          { key: "actions", header: "Actions", align: "right", cell: (row) => <RowActions><PaymentDialog project={{ id: row.id, name: row.name }} amount={toRupeeInput(row.outstanding)} type={row.collected > 0n ? "SECOND_INSTALLMENT" : "ADVANCE"} variant="outline" /></RowActions> },
        ]}
      />
    </>
  );
}
