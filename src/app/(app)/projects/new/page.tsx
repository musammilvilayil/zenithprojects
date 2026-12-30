import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/common";
import { ProjectForm } from "@/components/projects/project-form";
import { ABSTRACT_EXTENSIONS, extensionOf } from "@/lib/files";
import { code } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { seeAbstract } from "@/server/crm/client-abstract";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { env } from "@/server/env";
import type { Search } from "@/server/list";
import { leadProjectDefaults, projectDefaults } from "@/server/projects/view";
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
  const abstract = { limitMb: env.uploadMaxBytes / 1024 / 1024, files: [] as { id: string; name: string }[], auto: undefined as { id: string; name: string } | undefined, chosen: [] as string[] };

  if (params.lead) {
    const lead = await db.lead.findUnique({ where: { id: params.lead }, include: { college: true, department: true, referral: true, client: true, project: { select: { id: true } }, documents: { where: { status: "READY", archivedAt: null, OR: [{ abstractSource: null }, { abstractSource: { status: { not: "FAILED" } } }] }, orderBy: { createdAt: "desc" }, select: { id: true, originalName: true, category: true } } } });
    if (!lead) notFound();
    if (lead.project) redirect(`/projects/${lead.project.id}`);
    if (lead.mergedIntoId) redirect(`/projects/new?lead=${lead.mergedIntoId}`);
    for (const item of [lead.college, lead.department, lead.referral, lead.client]) if (item) labels[item.id] = item.name;
    defaults = leadProjectDefaults(lead, rules, partners.map((item) => item.value));
    labels[String(defaults.client)] = lead.client?.name ?? lead.clientName;
    const readable = lead.documents.filter((item) => ABSTRACT_EXTENSIONS.some((extension) => extension === extensionOf(item.originalName)));
    abstract.files = readable.slice(0, 5).map((item) => ({ id: item.id, name: item.originalName }));
    // Usually the enquiry already has what its abstract says. Otherwise the form reads it as soon as it opens.
    const unread = readable.find((item) => item.category === "ABSTRACT" && (!lead.projectTitle || lead.requirements === seeAbstract(item.originalName)));
    abstract.auto = unread && { id: unread.id, name: unread.originalName };
    abstract.chosen = [lead.category && "category", lead.projectType && "projectType"].filter((item): item is string => !!item);
    from = `${code("lead", lead.number)} ${lead.clientName}`;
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
      <ProjectForm defaults={defaults} labels={labels} partners={partners} shares={shares} abstract={abstract} />
    </div>
  );
}
