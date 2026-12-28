import type { Metadata } from "next";
import { Money, PageHeader, Stat } from "@/components/common";
import { Filters, Pagination } from "@/components/filters";
import { commissionInclude, CommissionTable } from "@/components/finance/commissions";
import { FinanceTabs } from "@/components/finance/tabs";
import type { Prisma } from "@/generated/prisma/client";
import { COMMISSION_STATUS, options } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getBook } from "@/server/finance/book";
import { commissionPositions, commissionTotals } from "@/server/finance/view";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Commissions" };

export default async function CommissionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.view");
  const params = await searchParams;
  const status = oneOf(params.status, COMMISSION_STATUS);
  const q = params.q?.trim();
  const where: Prisma.ProjectCommissionWhereInput = {
    ...(status ? { status } : {}),
    ...(params.referral ? { referralId: params.referral } : {}),
    ...(q ? { OR: [{ project: { name: contains(q) } }, { referral: { name: contains(q) } }] } : {}),
  };
  const [total, book, matching, referral] = await Promise.all([
    db.projectCommission.count({ where }),
    getBook(),
    db.projectCommission.findMany({ where, select: { id: true } }),
    params.referral ? db.referral.findUnique({ where: { id: params.referral }, select: { name: true } }) : null,
  ]);
  const { page, pages, skip, take } = readPage(params, total);
  const rows = await db.projectCommission.findMany({ where, orderBy: { snapshotAt: "desc" }, skip, take, include: commissionInclude });
  const positions = commissionPositions(book);
  const totals = commissionTotals(matching.map((item) => positions.get(item.id)!));
  return (
    <>
      <PageHeader title="Finance" description="What referral people have earned. Only approved commission is taken off project profit." />
      <FinanceTabs active="commissions" />
      <Filters
        search="Search project or person"
        filters={[
          { name: "status", label: "Status", options: options(COMMISSION_STATUS) },
          { name: "referral", label: "Referral person", source: "referrals", current: referral?.name },
        ]}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Earned" value={<Money value={totals.earned} />} />
        <Stat label="Waiting for approval" value={<Money value={totals.awaitingApproval} />} tone={totals.awaitingApproval > 0n ? "warning" : undefined} />
        <Stat label="Paid" value={<Money value={totals.paid} />} />
        <Stat label="Outstanding" value={<Money value={totals.outstanding} />} />
      </div>
      <CommissionTable rows={rows} positions={positions} empty="A commission is created when a project referred by someone is confirmed." />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "commission" : "commissions"} />
    </>
  );
}
