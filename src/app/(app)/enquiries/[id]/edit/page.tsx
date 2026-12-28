import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LeadForm } from "@/components/crm/lead-form";
import { PageHeader } from "@/components/common";
import { requireUser } from "@/server/auth/session";
import { leadDefaults, partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Edit enquiry" };

export default async function EditEnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("crm.manage");
  const { id } = await params;
  const [lead, partners] = await Promise.all([db.lead.findUnique({ where: { id }, include: { college: true, department: true, referral: true, client: true } }), partnerOptions()]);
  if (!lead) notFound();
  const labels = Object.fromEntries([lead.college, lead.department, lead.referral, lead.client].filter((item) => item !== null).map((item) => [item.id, item.name]));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${lead.clientName}`} back={{ href: `/enquiries/${id}`, label: "Back to enquiry" }} />
      <LeadForm id={id} defaults={leadDefaults(lead)} labels={labels} partners={partners} />
    </div>
  );
}
