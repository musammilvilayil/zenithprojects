import type { Metadata } from "next";
import { Handshake, Plus } from "lucide-react";
import { EmptyState, LinkButton, Money, PageHeader, Stat, Tag } from "@/components/common";
import { PeopleTabs } from "@/components/crm/tabs";
import { DataTable } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import type { Prisma } from "@/generated/prisma/client";
import { options, parseCode, REFERRAL_STATUS, REFERRAL_TYPE } from "@/lib/labels";
import { formatPhone, phoneDigits } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getBook } from "@/server/finance/book";
import { describeRule } from "@/server/finance/commission";
import { commissionPositions, commissionTotals } from "@/server/finance/view";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Referrals" };

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("crm.manage");
  const params = await searchParams;
  const q = params.q?.trim();
  const digits = phoneDigits(q);
  const number = q ? parseCode("referral", q) : null;
  const type = oneOf(params.type, REFERRAL_TYPE);
  const status = oneOf(params.status, REFERRAL_STATUS);
  const where: Prisma.ReferralWhereInput = {
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(params.college ? { collegeId: params.college } : {}),
    ...(q ? { OR: [{ name: contains(q) }, { email: contains(q) }, { college: { name: contains(q) } }, ...(digits.length >= 4 ? [{ phoneKey: { contains: digits } }] : []), ...(number ? [{ number }] : [])] } : {}),
  };
  const [total, college, book] = await Promise.all([db.referral.count({ where }), params.college ? db.college.findUnique({ where: { id: params.college }, select: { name: true } }) : null, getBook()]);
  const { page, pages, skip, take } = readPage(params, total);
  const referrals = await db.referral.findMany({
    where,
    orderBy: [{ status: "asc" }, { name: "asc" }],
    skip,
    take,
    include: { college: { select: { name: true } }, rules: { where: { endsAt: null }, take: 1 }, _count: { select: { leads: { where: { mergedIntoId: null } }, projects: true } } },
  });
  const positions = [...commissionPositions(book).values()];
  const everyone = commissionTotals(positions);
  const mine = new Map(referrals.map((item) => [item.id, commissionTotals(positions.filter((position) => position.referralId === item.id))]));
  const filtered = Object.keys(params).some((key) => key !== "page");
  return (
    <>
      <PageHeader title="People" description="People who send you work, and what each one has earned.">
        <LinkButton href="/finance/commissions" variant="outline">
          All commissions
        </LinkButton>
        <LinkButton href="/referrals/new">
          <Plus aria-hidden /> New referral person
        </LinkButton>
      </PageHeader>
      <PeopleTabs active="referrals" />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Commission earned" value={<Money value={everyone.earned} />} />
        <Stat label="Waiting for approval" value={<Money value={everyone.awaitingApproval} />} tone={everyone.awaitingApproval > 0n ? "warning" : undefined} href="/finance/commissions?status=PENDING" />
        <Stat label="Paid" value={<Money value={everyone.paid} />} />
        <Stat label="Outstanding" value={<Money value={everyone.outstanding} />} />
      </div>
      <Filters
        search="Search name, phone or college"
        filters={[
          { name: "type", label: "Type", options: options(REFERRAL_TYPE) },
          { name: "status", label: "Status", options: options(REFERRAL_STATUS) },
          { name: "college", label: "College", source: "colleges", current: college?.name },
        ]}
      />
      <DataTable
        caption="Referral people"
        rows={referrals}
        rowKey={(item) => item.id}
        href={(item) => `/referrals/${item.id}`}
        muted={(item) => item.status === "INACTIVE"}
        empty={
          filtered ? (
            <EmptyState icon={Handshake} title="No referral people match these filters" />
          ) : (
            <EmptyState icon={Handshake} title="No referral people yet" action={<LinkButton href="/referrals/new"><Plus aria-hidden /> New referral person</LinkButton>}>
              Add their phone number and rate. Enquiries and commissions can then be linked to them.
            </EmptyState>
          )
        }
        columns={[
          { key: "name", header: "Name", cell: (item) => item.name, mobile: "title" },
          { key: "type", header: "Type", cell: (item) => REFERRAL_TYPE[item.type] },
          { key: "phone", header: "Phone", cell: (item) => formatPhone(item.phone) || <span className="text-faint">—</span> },
          { key: "college", header: "College", cell: (item) => item.college?.name ?? <span className="text-faint">—</span>, mobile: "hidden" },
          { key: "rate", header: "Rate for new projects", cell: (item) => (item.rules[0] ? describeRule(item.rules[0]) : "Not set") },
          { key: "leads", header: "Enquiries", align: "right", cell: (item) => item._count.leads },
          { key: "projects", header: "Projects", align: "right", cell: (item) => item._count.projects },
          { key: "earned", header: "Earned", align: "right", cell: (item) => <Money value={mine.get(item.id)!.earned} /> },
          { key: "outstanding", header: "Outstanding", align: "right", cell: (item) => <Money value={mine.get(item.id)!.outstanding} /> },
          { key: "status", header: "Status", cell: (item) => <Tag tone={item.status === "ACTIVE" ? "success" : "neutral"}>{REFERRAL_STATUS[item.status]}</Tag> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "person" : "people"} />
    </>
  );
}
