import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common";
import { TaskForm } from "@/components/tasks/task-form";
import { toDay } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Edit task" };

const hours = (minutes: number | null) => (minutes === null ? "" : String(Math.round((minutes / 60) * 100) / 100));

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("projects.manage");
  const { id } = await params;
  const [task, partners] = await Promise.all([db.projectTask.findUnique({ where: { id }, include: { project: { select: { id: true, name: true } } } }), partnerOptions()]);
  if (!task) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Edit task" back={{ href: `/tasks/${id}`, label: "Back to task" }} />
      <TaskForm
        id={id}
        partners={partners}
        labels={task.project ? { [task.project.id]: task.project.name } : {}}
        defaults={{
          title: task.title,
          description: task.description ?? "",
          projectId: task.projectId ?? "",
          parentId: task.parentId ?? "",
          assigneeId: task.assigneeId ?? "",
          startDate: task.startDate ? toDay(task.startDate) : "",
          dueDate: task.dueDate ? toDay(task.dueDate) : "",
          priority: task.priority,
          status: task.status,
          estimate: hours(task.estimatedMinutes),
          actual: hours(task.actualMinutes),
        }}
      />
    </div>
  );
}
