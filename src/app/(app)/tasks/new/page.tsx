import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { TaskForm } from "@/components/tasks/task-form";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "New task" };

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser("projects.manage");
  const params = await searchParams;
  const [partners, project] = await Promise.all([partnerOptions(), params.project ? db.project.findUnique({ where: { id: params.project }, select: { id: true, name: true } }) : null]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New task" back={{ href: "/tasks", label: "Tasks and deadlines" }} />
      <TaskForm partners={partners} defaults={{ projectId: project?.id ?? "", assigneeId: user.partnerId ?? "" }} labels={project ? { [project.id]: project.name } : {}} />
    </div>
  );
}
