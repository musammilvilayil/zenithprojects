import type { Metadata } from "next";
import { Pencil } from "lucide-react";
import { notFound } from "next/navigation";
import { deleteReferral, setReferralActive } from "@/actions/crm";
import { ActivityList } from "@/components/activity-list";
import { Details, EmptyState, LinkButton, LinkTabs, Money, PageHeader, Panel, Stat, Tag, TextLink } from "@/components/common";
import { LeadMiniList } from "@/components/crm/lead-list";
import { DataTable, RowActions } from "@/components/data-table";
import { commissionInclude, CommissionTable } from "@/components/finance/commissions";
import { ReverseDialog } from "@/components/finance/dialogs";
import { RecordMenu } from "@/components/record-menu";
import { formatDay, today } from "@/lib/dates";
import { code, PAYMENT_METHOD, REFERRAL_STATUS, REFERRAL_TYPE } from "@/lib/labels";
import { formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { describeRule } from "@/server/finance/commission";
import { commissionPositions, commissionTotals } from "@/server/finance/view";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "Referral person" };

export default async function ReferralPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  await requireUser("crm.manage");
  const { id } = await params;
  const { tab = "commissions" } = await searchParams;
  const referral = await db.referral.findUnique({
    where: { id },
    include: {
      college: true,
      rules: { orderBy: { startsAt: "desc" } },
      commissions: { orderBy: { snapshotAt: "desc" }, include: { ...commissionInclude, payments: { include: { reversal: { select: { id: true } } } } } },
      _count: { select: { leads: { where: { mergedIntoId: null } }, projects: true } },
    },
  });
  if (!referral) notFound();
  const book = await loadBook(db, referral.commissions.map((item) => item.projectId));
  const all = commissionPositions(book);
  const positions = new Map(referral.commissions.map((item) => [item.id, all.get(item.id)!]));
  const totals = commissionTotals(positions.values());
  const payments = referral.commissions.flatMap((item) => item.payments.map((payment) => ({ ...payment, project: item.project }))).sort((a, b) => b.number - a.number);
  const activity = tab === "activity" ? await db.activityLog.findMany({ where: { OR: [{ entity: "Referral", entityId: id }, { entity: "ProjectCommission", entityId: { in: referral.commissions.map((item) => item.id) } }] }, orderBy: { createdAt: "desc" }, take: 60, include: { user: { select: { name: true } } } }) : [];
  const current = referral.rules.find((rule) => !rule.endsAt);
  const tabs = [
    { key: "commissions", label: "Commissions", count: referral.commissions.length },
    { key: "payments", label: "Payouts", count: payments.length },
    { key: "enquiries", label: "Enquiries", count: referral._count.leads },
    { key: "rates", label: "Rate history", count: referral.rules.length },
    { key: "activity", label: "Activity" },
  ].map((item) => ({ ...item, href: item.key === "commissions" ? `/referrals/${id}` : `/referrals/${id}?tab=${item.key}` }));
  const linked = referral._count.leads + referral._count.projects + referral.commissions.length;
  return (
    <>
      <PageHeader
        title={referral.name}
        back={{ href: "/referrals", label: "Referrals" }}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{code("referral", referral.number)}</span>
            <Tag>{REFERRAL_TYPE[referral.type]}</Tag>
            <Tag tone={referral.status === "ACTIVE" ? "success" : "neutral"}>{REFERRAL_STATUS[referral.status]}</Tag>
          </>
        }
      >
        <LinkButton href={`/referrals/${id}/edit`} variant="outline">
          <Pencil aria-hidden /> Edit
        </LinkButton>
        <RecordMenu id={id} name={referral.name} archived={referral.status === "INACTIVE"} archive={setReferralActive} remove={linked ? undefined : deleteReferral} backTo="/referrals" archiveWord="Make inactive" restoreWord="Make active" archiveNote="They no longer appear when choosing a referral person. Commissions already earned are not changed." />
      </PageHeader>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Projects referred" value={referral._count.projects} />
        <Stat label="Earned" value={<Money value={totals.earned} />} />
        <Stat label="Waiting for approval" value={<Money value={totals.awaitingApproval} />} tone={totals.awaitingApproval > 0n ? "warning" : undefined} />
        <Stat label="Paid" value={<Money value={totals.paid} />} />
        <Stat label="Outstanding" value={<Money value={totals.outstanding} />} />
      </div>
      <Panel title="Details" className="mb-5">
        <Details
          columns={3}
          items={[
            { label: "Phone", value: referral.phone && <a href={`tel:${referral.phone}`}>{formatPhone(referral.phone)}</a> },
            { label: "Email", value: referral.email && <a href={`mailto:${referral.email}`}>{referral.email}</a> },
            { label: "College", value: referral.college && <TextLink href={`/colleges/${referral.college.id}`}>{referral.college.name}</TextLink> },
            { label: "Rate for new projects", value: current && describeRule(current) },
            { label: "Added", value: formatDay(today(referral.createdAt)) },
            { label: "Notes", value: referral.notes },
          ]}
        />
      </Panel>
      <LinkTabs label="Referral records" active={tab} items={tabs} />
      {tab === "payments" ? (
        <DataTable
          caption="Commission payouts"
          rows={payments}
          rowKey={(row) => row.id}
          muted={(row) => !!row.reversal || !!row.reversalOfId}
          empty={<EmptyState title="Nothing paid yet">Approve a commission first, then record the payout.</EmptyState>}
          columns={[
            { key: "code", header: "Payout", cell: (row) => code("commissionPayment", row.number), mobile: "title" },
            { key: "date", header: "Date", cell: (row) => formatDay(row.paidOn) },
            { key: "project", header: "Project", cell: (row) => row.project.name },
            { key: "method", header: "Method", cell: (row) => [PAYMENT_METHOD[row.method], row.reference].filter(Boolean).join(", ") },
            { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} signed /> },
            { key: "actions", header: "Actions", align: "right", cell: (row) => <RowActions>{row.reversalOfId ? "Reversal" : row.reversal ? "Reversed" : <ReverseDialog kind="commission" id={row.id} what={code("commissionPayment", row.number)} />}</RowActions> },
          ]}
        />
      ) : tab === "enquiries" ? (
        <LeadMiniList where={{ referralId: id }} empty="Enquiries this person referred are listed here." />
      ) : tab === "rates" ? (
        <DataTable
          caption="Rate history"
          rows={referral.rules}
          rowKey={(row) => row.id}
          empty={<EmptyState title="No rate set" />}
          columns={[
            { key: "rule", header: "Rate", cell: (row) => describeRule(row), mobile: "title" },
            { key: "from", header: "From", cell: (row) => formatDay(today(row.startsAt)) },
            { key: "to", header: "Until", cell: (row) => (row.endsAt ? formatDay(today(row.endsAt)) : "Now") },
          ]}
        />
      ) : tab === "activity" ? (
        <Panel>
          <ActivityList items={activity} empty="Rate changes, approvals and payouts appear here." />
        </Panel>
      ) : (
        <CommissionTable rows={referral.commissions} positions={positions} hide="referral" empty="A commission is created when a project referred by this person is confirmed." />
      )}
    </>
  );
}
