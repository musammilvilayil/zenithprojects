import type { Metadata } from "next";
import { Money, PageHeader, Stat } from "@/components/common";
import { Filters, Pagination } from "@/components/filters";
import { LedgerTable, ledgerInclude } from "@/components/finance/ledger";
import { FinanceTabs } from "@/components/finance/tabs";
import type { Prisma } from "@/generated/prisma/client";
import { dateFilter, resolveRange } from "@/lib/dates";
import { options, parseCode, TRANSACTION_TYPE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Ledger" };

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.view");
  const params = await searchParams;
  const type = oneOf(params.type, TRANSACTION_TYPE);
  const q = params.q?.trim();
  const number = q ? parseCode("transaction", q) : null;
  const where: Prisma.FinancialTransactionWhereInput = {
    ...(params.range ? { occurredOn: dateFilter(resolveRange(params, "all")) } : {}),
    ...(type ? { type } : {}),
    ...(params.project ? { projectId: params.project } : {}),
    ...(q ? { OR: [{ description: contains(q) }, { reference: contains(q) }, ...(number ? [{ number }] : [])] } : {}),
  };
  const [total, moneyIn, moneyOut, project] = await Promise.all([
    db.financialTransaction.count({ where }),
    db.financialTransaction.aggregate({ where: { ...where, amountPaise: { gt: 0 } }, _sum: { amountPaise: true } }),
    db.financialTransaction.aggregate({ where: { ...where, amountPaise: { lt: 0 } }, _sum: { amountPaise: true } }),
    params.project ? db.project.findUnique({ where: { id: params.project }, select: { name: true } }) : null,
  ]);
  const { page, pages, skip, take } = readPage(params, total, 40);
  const rows = await db.financialTransaction.findMany({ where, orderBy: [{ occurredOn: "desc" }, { number: "desc" }], skip, take, include: ledgerInclude });
  const [plus, minus] = [moneyIn._sum.amountPaise ?? 0n, moneyOut._sum.amountPaise ?? 0n];
  return (
    <>
      <PageHeader title="Finance" description="Every money entry in order. Entries cannot be edited or deleted; mistakes are reversed." />
      <FinanceTabs active="ledger" />
      <Filters
        search="Search description or reference"
        range
        filters={[
          { name: "type", label: "Every type", options: options(TRANSACTION_TYPE) },
          { name: "project", label: "Project", source: "projects", current: project?.name },
        ]}
      />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="In" value={<Money value={plus} />} />
        <Stat label="Out" value={<Money value={minus} />} />
        <Stat label="Net" value={<Money value={plus + minus} signed />} />
      </div>
      <LedgerTable rows={rows} empty="Change the filters to see other entries." />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "entry" : "entries"} />
    </>
  );
}
