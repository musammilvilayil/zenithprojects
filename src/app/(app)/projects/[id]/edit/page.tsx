import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common";
import { ProjectForm } from "@/components/projects/project-form";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { projectDefaults } from "@/server/projects/view";
import { getProfitRules } from "@/server/settings";

export const metadata: Metadata = { title: "Edit project" };

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("projects.manage");
  const { id } = await params;
  const [project, partners, rules] = await Promise.all([
    db.project.findUnique({ where: { id }, include: { allocations: { include: { partner: true } }, client: true, college: true, department: true, referral: true } }),
    partnerOptions(),
    getProfitRules(),
  ]);
  if (!project) notFound();
  const labels = Object.fromEntries([project.client, project.college, project.department, project.referral].flatMap((item) => (item ? [[item.id, item.name]] : [])));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${project.name}`} back={{ href: `/projects/${id}`, label: "Back to project" }} />
      <ProjectForm id={id} defaults={projectDefaults(rules, [], project)} labels={labels} partners={partners} shares={{ software: String(rules.softwareShareBps / 100), hardware: String(rules.hardwareShareBps / 100) }} />
    </div>
  );
}
