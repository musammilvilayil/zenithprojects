import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/common";
import { ProjectForm } from "@/components/projects/project-form";
import { toRupeeInput } from "@/lib/money";
import { code, HARDWARE_CATEGORIES } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import type { Search } from "@/server/list";
import { projectDefaults } from "@/server/projects/view";
import { getProfitRules } from "@/server/settings";

export const metadata: Metadata = { title: "New project" };

/** `?lead=` converts an enquiry, `?client=` starts from a client record. */
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("projects.manage");
  const params = await searchParams;
  const [partners, rules] = await Promise.all([partnerOptions(), getProfitRules()]);
  const base = projectDefaults(rules, partners.map((item) => item.value));
  const shares = { software: String(rules.softwareShareBps / 100), hardware: String(rules.hardwareShareBps / 100) };
  const labels: Record<string, string> = {};
  let defaults: typeof base & Record<string, unknown> = base;
  let from: string | null = null;

  if (params.lead) {
    const lead = await db.lead.findUnique({ where: { id: params.lead }, include: { college: true, department: true, referral: true, client: true, project: { select: { id: true } } } });
    if (!lead) notFound();
    if (lead.project) redirect(`/projects/${lead.project.id}`);
    if (lead.mergedIntoId) redirect(`/projects/new?lead=${lead.mergedIntoId}`);
    for (const item of [lead.college, lead.department, lead.referral, lead.client]) if (item) labels[item.id] = item.name;
    const client = lead.clientId ?? `new:${lead.clientName}`;
    labels[client] = lead.client?.name ?? lead.clientName;
    from = `${code("lead", lead.number)} ${lead.clientName}`;
    defaults = {
      ...base,
      leadId: lead.id,
      client,
      clientPhone: lead.phone ?? lead.whatsapp ?? "",
      description: lead.requirements ?? "",
      category: lead.category ?? base.category,
      projectType: lead.projectType ?? base.projectType,
      college: lead.collegeId ?? "",
      department: lead.departmentId ?? "",
      course: lead.course ?? "",
      academicYear: lead.academicYear ?? "",
      quoted: toRupeeInput(lead.quotedPaise),
      agreed: toRupeeInput(lead.quotedPaise),
      referralSource: lead.referralSource,
      referralId: lead.referralId ?? "",
      notes: lead.notes ?? "",
      assignedPartnerIds: lead.assignedPartnerId ? [lead.assignedPartnerId] : base.assignedPartnerIds,
      share1: lead.category && HARDWARE_CATEGORIES.includes(lead.category) ? shares.hardware : base.share1,
    };
  } else if (params.client) {
    const client = await db.client.findUnique({ where: { id: params.client }, include: { college: true, department: true } });
    if (!client) notFound();
    for (const item of [client, client.college, client.department]) if (item) labels[item.id] = item.name;
    defaults = { ...base, client: client.id, college: client.collegeId ?? "", department: client.departmentId ?? "", course: client.course ?? "", academicYear: client.academicYear ?? "", referralSource: "EXISTING_CLIENT" };
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={from ? "Convert to project" : "New project"} back={params.lead ? { href: `/enquiries/${params.lead}`, label: "Back to enquiry" } : { href: "/projects", label: "Projects" }} />
      {from && (
        <Notice className="mb-5" title={`From ${from}`}>
          Everything saved with the enquiry is filled in below. Its notes, files and history stay linked to the project.
        </Notice>
      )}
      <ProjectForm defaults={defaults} labels={labels} partners={partners} shares={shares} />
    </div>
  );
}
