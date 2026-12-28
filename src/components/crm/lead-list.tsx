import { EmptyState, Tag } from "@/components/common";
import { DataTable } from "@/components/data-table";
import type { Prisma } from "@/generated/prisma/client";
import { formatDay } from "@/lib/dates";
import { code, LEAD_STATUS, LEAD_STATUS_TONE, REFERRAL_SOURCE } from "@/lib/labels";
import { db } from "@/server/db";

/** A short enquiry table for client, college and referral pages. */
export async function LeadMiniList({ where, empty }: { where: Prisma.LeadWhereInput; empty: string }) {
  const leads = await db.lead.findMany({ where: { mergedIntoId: null, ...where }, orderBy: { number: "desc" }, take: 100, include: { referral: { select: { name: true } } } });
  return (
    <DataTable
      caption="Enquiries"
      rows={leads}
      rowKey={(lead) => lead.id}
      href={(lead) => `/enquiries/${lead.id}`}
      empty={<EmptyState title="No enquiries yet">{empty}</EmptyState>}
      columns={[
        { key: "name", header: "Client", cell: (lead) => lead.clientName, mobile: "title" },
        { key: "code", header: "Lead", cell: (lead) => code("lead", lead.number), mobile: "hidden" },
        { key: "status", header: "Status", cell: (lead) => <Tag tone={LEAD_STATUS_TONE[lead.status]}>{LEAD_STATUS[lead.status]}</Tag> },
        { key: "source", header: "Source", cell: (lead) => lead.referral?.name ?? REFERRAL_SOURCE[lead.referralSource] },
        { key: "date", header: "Enquired", cell: (lead) => formatDay(lead.enquiryDate) },
      ]}
    />
  );
}
