import type { Metadata } from "next";
import { EmptyState, LinkTabs, Money, PageHeader, Panel, TextLink } from "@/components/common";
import { DataTable, RowActions } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import { ReverseDialog, WithdrawalDialog } from "@/components/finance/dialogs";
import { FinanceTabs } from "@/components/finance/tabs";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dateFilter, formatDay, resolveRange } from "@/lib/dates";
import { code, options, PAYMENT_METHOD, WITHDRAWAL_KIND } from "@/lib/labels";
import { formatBps, formatMoney } from "@/lib/money";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { getBook } from "@/server/finance/book";
import { projectPosition, totalsAsOf, totalsForRange, type Book } from "@/server/finance/engine";
import { oneOf, readPage, type Search } from "@/server/list";
import { getProfitRules } from "@/server/settings";

export const metadata: Metadata = { title: "Partner accounts" };

const TABS = { projects: "By project", withdrawals: "Withdrawals", settlements: "Settlement history" };

export default async function PartnersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.view");
  const params = await searchParams;
  const tab = oneOf(params.tab, TABS) ?? "projects";
  const [book, rules] = await Promise.all([getBook(), getProfitRules()]);
  const range = resolveRange(params, "all");
  const all = totalsAsOf(book);
  const period = totalsForRange(book, range);
  return (
    <>
      <PageHeader title="Finance" description="Each partner's share of the profit, what they have taken out and what is left." />
      <FinanceTabs active="partners" />
      <div className="mb-6 grid gap-5 lg:grid-cols-2">
        {all.partners.map((partner) => {
          const lines = [
            { label: "Share of project profit", value: partner.projectShare },
            ...(partner.overheads !== 0n ? [{ label: "General expenses charged", value: -partner.overheads }] : []),
            { label: "Profit withdrawn", value: -partner.withdrawn },
          ];
          return (
            <Panel key={partner.partnerId} title={partner.name} action={<WithdrawalDialog partner={{ id: partner.partnerId, name: partner.name }} pending={formatMoney(partner.pending)} reimbursement={formatMoney(partner.reimbursementDue)} />}>
              <p className="text-xs text-muted-foreground">Profit not withdrawn yet</p>
              <Money value={partner.pending} signed className="text-2xl font-semibold" />
              {partner.pending < 0n && <p className="mt-1 text-xs text-warning">More was withdrawn than earned so far.</p>}
              <dl className="mt-4 space-y-1.5 border-t pt-3 text-sm">
                {lines.map((line) => (
                  <div key={line.label} className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{line.label}</dt>
                    <dd>
                      <Money value={line.value} />
                    </dd>
                  </div>
                ))}
                <div className="flex justify-between gap-4 border-t pt-2">
                  <dt className="text-muted-foreground">Fixed by settlements</dt>
                  <dd>
                    <Money value={partner.settled} signed />
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Not settled yet</dt>
                  <dd>
                    <Money value={partner.projectShare - partner.settled} signed />
                  </dd>
                </div>
                {(partner.paidPersonally !== 0n || partner.reimbursed !== 0n) && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Owed back for expenses paid personally</dt>
                    <dd>
                      <Money value={partner.reimbursementDue} signed />
                    </dd>
                  </div>
                )}
              </dl>
            </Panel>
          );
        })}
      </div>
      <p className="mb-5 text-xs text-muted-foreground">
        New software projects split {formatBps(rules.softwareShareBps)} / {formatBps(10_000 - rules.softwareShareBps)}, hardware projects {formatBps(rules.hardwareShareBps)} / {formatBps(10_000 - rules.hardwareShareBps)}. <TextLink href="/settings/profit">Change the profit rules</TextLink>
      </p>
      <LinkTabs label="Partner records" active={tab} items={Object.entries(TABS).map(([key, label]) => ({ key, label, href: key === "projects" ? "/partners" : `/partners?tab=${key}` }))} />
      <Filters range keep={["tab"]} filters={tab === "withdrawals" ? [{ name: "partner", label: "Both partners", options: await partnerOptions() }, { name: "kind", label: "Every kind", options: options(WITHDRAWAL_KIND) }] : tab === "settlements" ? [{ name: "project", label: "Project", source: "projects" }] : []} />
      {tab === "projects" && (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {range.label}: {period.partners.map((partner) => `${partner.name} earned ${formatMoney(partner.projectShare)}`).join(", ")}.
          </p>
          <ByProject book={book} params={params} />
        </>
      )}
      {tab === "withdrawals" && <Withdrawals params={params} />}
      {tab === "settlements" && <Settlements params={params} partners={book.partners} />}
    </>
  );
}

async function ByProject({ book, params }: { book: Book; params: Search }) {
  const range = resolveRange(params, "all");
  const rows = [...book.projects.keys()]
    .map((id) => {
      const end = projectPosition(book, id, range.to);
      const start = range.from ? projectPosition(book, id, addDays(range.from, -1)) : null;
      return { id, end, profit: end.distributable - (start?.distributable ?? 0n), share: (partnerId: string) => (end.allocated.get(partnerId) ?? 0n) - (start?.allocated.get(partnerId) ?? 0n) };
    })
    .filter((row) => row.profit !== 0n || book.partners.some((partner) => row.share(partner.id) !== 0n));
  const { page, pages, skip, take } = readPage(params, rows.length);
  const details = new Map((await db.project.findMany({ where: { id: { in: rows.map((row) => row.id) } }, select: { id: true, number: true, name: true, confirmedOn: true } })).map((project) => [project.id, project]));
  const sorted = rows.sort((a, b) => details.get(b.id)!.number - details.get(a.id)!.number).slice(skip, skip + take);
  return (
    <>
      <DataTable
        caption="Earnings by project"
        rows={sorted}
        rowKey={(row) => row.id}
        href={(row) => `/projects/${row.id}?tab=finance`}
        empty={<EmptyState title="No profit in this period">Profit appears once a payment is recorded on a project.</EmptyState>}
        columns={[
          { key: "name", header: "Project", mobile: "title", cell: (row) => details.get(row.id)!.name },
          { key: "code", header: "Code", mobile: "hidden", cell: (row) => <span className="text-muted-foreground">{code("project", details.get(row.id)!.number)}</span> },
          { key: "profit", header: "Profit", align: "right", cell: (row) => <Money value={row.profit} signed /> },
          ...book.partners.map((partner) => ({ key: partner.id, header: partner.name, align: "right" as const, cell: (row: (typeof rows)[number]) => <Money value={row.share(partner.id)} signed /> })),
          { key: "unsettled", header: "Not settled yet", align: "right", cell: (row) => <Money value={row.end.unsettledProfit} signed /> },
        ]}
      />
      <Pagination page={page} pages={pages} total={rows.length} noun={rows.length === 1 ? "project" : "projects"} />
    </>
  );
}



async function Withdrawals({ params }: { params: Search }) {
  const kind = oneOf(params.kind, WITHDRAWAL_KIND);
  const where: Prisma.PartnerWithdrawalWhereInput = { ...(params.range ? { withdrawnOn: dateFilter(resolveRange(params, "all")) } : {}), ...(params.partner ? { partnerId: params.partner } : {}), ...(kind ? { kind } : {}) };
  const total = await db.partnerWithdrawal.count({ where });
  const { page, pages, skip, take } = readPage(params, total);
  const rows = await db.partnerWithdrawal.findMany({ where, orderBy: [{ withdrawnOn: "desc" }, { number: "desc" }], skip, take, include: { partner: true, reversal: { select: { id: true } }, user: { select: { name: true } } } });
  return (
    <>
      <DataTable
        caption="Withdrawals"
        rows={rows}
        rowKey={(row) => row.id}
        muted={(row) => !!row.reversal || !!row.reversalOfId}
        empty={<EmptyState title="No withdrawals">Record one whenever a partner takes money out.</EmptyState>}
        columns={[
          { key: "partner", header: "Partner", mobile: "title", cell: (row) => row.partner.name },
          { key: "code", header: "Number", cell: (row) => <span className="text-muted-foreground">{code("withdrawal", row.number)}</span> },
          { key: "date", header: "Date", cell: (row) => formatDay(row.withdrawnOn) },
          { key: "kind", header: "What for", cell: (row) => WITHDRAWAL_KIND[row.kind] },
          { key: "method", header: "Method", cell: (row) => [PAYMENT_METHOD[row.method], row.reference].filter(Boolean).join(", ") },
          { key: "by", header: "Recorded by", mobile: "hidden", cell: (row) => row.user.name },
          { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} /> },
          { key: "actions", header: "Actions", align: "right", cell: (row) => <RowActions>{row.reversalOfId ? "Reversal" : row.reversal ? "Reversed" : <ReverseDialog kind="withdrawal" id={row.id} what={code("withdrawal", row.number)} />}</RowActions> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "withdrawal" : "withdrawals"} />
    </>
  );
}

async function Settlements({ params, partners }: { params: Search; partners: Book["partners"] }) {
  const where: Prisma.PartnerSettlementWhereInput = { ...(params.range ? { settledOn: dateFilter(resolveRange(params, "all")) } : {}), ...(params.project ? { projectId: params.project } : {}) };
  const total = await db.partnerSettlement.count({ where });
  const { page, pages, skip, take } = readPage(params, total);
  const rows = await db.partnerSettlement.findMany({ where, orderBy: { number: "desc" }, skip, take, include: { project: { select: { id: true, name: true } }, lines: true, user: { select: { name: true } } } });
  return (
    <>
      <DataTable
        caption="Settlement history"
        rows={rows}
        rowKey={(row) => row.id}
        href={(row) => `/projects/${row.project.id}?tab=finance`}
        empty={<EmptyState title="Nothing settled yet">Open a project&apos;s Finance tab and settle its split once both of you agree the figures.</EmptyState>}
        columns={[
          { key: "project", header: "Project", mobile: "title", cell: (row) => row.project.name },
          { key: "code", header: "Settlement", cell: (row) => <span className="text-muted-foreground">{code("settlement", row.number)}</span> },
          { key: "date", header: "Date", cell: (row) => formatDay(row.settledOn) },
          { key: "profit", header: "Profit settled", align: "right", cell: (row) => <Money value={row.distributablePaise} signed /> },
          ...partners.map((partner) => ({
            key: partner.id,
            header: partner.name,
            align: "right" as const,
            cell: (row: (typeof rows)[number]) => {
              const line = row.lines.find((item) => item.partnerId === partner.id);
              return (
                <>
                  <Money value={line?.amountPaise ?? 0n} signed /> {line && <span className="text-xs text-faint">{formatBps(line.shareBps)}</span>}
                </>
              );
            },
          })),
          { key: "by", header: "Settled by", mobile: "hidden", cell: (row) => row.user.name },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "settlement" : "settlements"} />
    </>
  );
}
