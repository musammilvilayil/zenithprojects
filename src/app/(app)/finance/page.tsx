import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { LinkButton, Money, PageHeader, Panel, Stat, TextLink } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { Filters } from "@/components/filters";
import { FinanceTabs } from "@/components/finance/tabs";
import { LedgerTable, ledgerInclude } from "@/components/finance/ledger";
import { dateFilter, formatDay, resolveRange, today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getBook } from "@/server/finance/book";
import { totalsForRange } from "@/server/finance/engine";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "Finance" };

export default async function FinancePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.view");
  const params = await searchParams;
  const range = resolveRange(params, "month");
  const [book, latest] = await Promise.all([getBook(), db.financialTransaction.findMany({ where: { occurredOn: dateFilter(range) }, orderBy: [{ occurredOn: "desc" }, { number: "desc" }], take: 8, include: ledgerInclude })]);
  const totals = totalsForRange(book, range);
  const flow = [
    { label: "Payments collected", value: totals.collected },
    { label: "Project expenses", value: -totals.projectExpenses },
    { label: "Approved commission", value: -totals.commissionApproved },
    { label: "Project profit", value: totals.projectProfit, strong: true },
    { label: "General business expenses", value: -totals.generalExpenses },
    { label: "Left after general expenses", value: totals.projectProfit - totals.generalExpenses, strong: true },
  ];
  return (
    <>
      <PageHeader title="Finance" description="Money received, money spent and what is still owed.">
        <LinkButton href="/expenses/new" variant="outline">
          Record expense
        </LinkButton>
        <LinkButton href="/finance/payments/new">
          <Plus aria-hidden /> Record payment
        </LinkButton>
      </PageHeader>
      <FinanceTabs active="overview" />
      <Filters range />
      <p className="mb-3 text-sm text-muted-foreground">{range.label}</p>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Agreed in new projects" value={<Money value={totals.agreed} />} hint="Not received yet" />
        <Stat label="Payments received" value={<Money value={totals.collected} />} href="/finance/payments" />
        <Stat label="Expenses" value={<Money value={totals.expenses} />} href="/expenses" />
        <Stat label="Project profit" value={<Money value={totals.projectProfit} signed />} hint="Collected, less costs and commission" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Still to collect" value={<Money value={totals.outstanding} />} href="/finance/due" tone={totals.outstanding > 0n ? "warning" : undefined} hint={range.to && range.to < today() ? `On ${formatDay(range.to)}` : "Now"} />
        <Stat label="Commission not paid" value={<Money value={totals.commissionOutstanding} />} href="/finance/commissions" />
        <Stat label="Withdrawn by partners" value={<Money value={totals.withdrawn} />} href="/partners" />
        <Stat label="Money in the business" value={<Money value={totals.cash} signed />} hint="Everything recorded in, less everything out" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="From payments to profit">
          <dl className="text-sm">
            {flow.map((line) => (
              <div key={line.label} className={line.strong ? "my-1 flex justify-between gap-4 border-t pt-2 font-semibold" : "flex justify-between gap-4 py-1"}>
                <dt className={line.strong ? undefined : "text-muted-foreground"}>{line.label}</dt>
                <dd>
                  <Money value={line.value} signed={line.strong} />
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="Partner earnings" action={<TextLink href="/partners" className="text-xs text-muted-foreground">Partner accounts</TextLink>}>
          <DataTable
            caption="Partner earnings"
            rows={totals.partners}
            rowKey={(row) => row.partnerId}
            empty={null}
            columns={[
              { key: "name", header: "Partner", cell: (row) => row.name, mobile: "title" },
              { key: "allocated", header: "Earned", align: "right", cell: (row) => <Money value={row.allocated} signed /> },
              { key: "withdrawn", header: "Withdrawn", align: "right", cell: (row) => <Money value={row.withdrawn} /> },
              { key: "pending", header: "Balance now", align: "right", cell: (row) => <Money value={row.pending} signed /> },
            ]}
          />
        </Panel>
      </div>
      <div className="mt-5">
        <h2 className="mb-3 text-sm font-semibold">Latest transactions</h2>
        <LedgerTable rows={latest} empty="Payments, expenses, commission payouts and withdrawals are listed here." />
      </div>
    </>
  );
}
