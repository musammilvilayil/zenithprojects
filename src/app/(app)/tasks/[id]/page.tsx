import type { Metadata } from "next";
import { Pencil } from "lucide-react";
import { notFound } from "next/navigation";
import { setTaskStatus } from "@/actions/projects";
import { Details, EmptyState, LinkButton, PageHeader, Panel, Tag, TextLink } from "@/components/common";
import { StatusSelect } from "@/components/status-select";
import { Checklist, CommentForm, DeleteTaskButton } from "@/components/tasks/controls";
import { DueDate, TaskList, taskInclude } from "@/components/tasks/list";
import { TaskDialog } from "@/components/tasks/task-form";
import { formatDay, formatTimestamp } from "@/lib/dates";
import { code, options, PRIORITY, PRIORITY_TONE, TASK_STATUS, TASK_STATUS_TONE } from "@/lib/labels";
import { formatMinutes } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Task" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("projects.manage");
  const { id } = await params;
  const [task, partners] = await Promise.all([
    db.projectTask.findUnique({
      where: { id },
      include: { project: true, parent: true, assignee: true, subtasks: { include: taskInclude, orderBy: { number: "asc" } }, checklist: { orderBy: { position: "asc" } }, comments: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true } } } } },
    }),
    partnerOptions(),
  ]);
  if (!task) notFound();
  const back = task.parent ? { href: `/tasks/${task.parent.id}`, label: task.parent.title } : task.project ? { href: `/projects/${task.project.id}?tab=tasks`, label: task.project.name } : { href: "/tasks", label: "Tasks and deadlines" };
  const done = task.status === "COMPLETED";
  return (
    <>
      <PageHeader
        title={task.title}
        back={back}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{code("task", task.number)}</span>
            <Tag tone={TASK_STATUS_TONE[task.status]}>{TASK_STATUS[task.status]}</Tag>
            {!done && <Tag tone={PRIORITY_TONE[task.priority]}>{PRIORITY[task.priority]} priority</Tag>}
          </>
        }
      >
        <StatusSelect id={id} value={task.status} options={options(TASK_STATUS)} action={setTaskStatus} label="Task status" />
        <LinkButton href={`/tasks/${id}/edit`} variant="outline">
          <Pencil aria-hidden /> Edit
        </LinkButton>
        <DeleteTaskButton id={id} title={task.title} subtasks={task.subtasks.length} backTo={back.href} />
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {task.description && (
            <Panel title="Details">
              <p className="text-sm break-words whitespace-pre-line">{task.description}</p>
            </Panel>
          )}
          <Panel title="Checklist">
            <Checklist taskId={id} items={task.checklist.map(({ id: key, text, done: ticked }) => ({ id: key, text, done: ticked }))} />
          </Panel>
          {!task.parentId && (
            <Panel title="Subtasks" action={<TaskDialog projectId={task.projectId} parentId={id} assigneeId={task.assigneeId} partners={partners} label="Add subtask" variant="outline" />}>
              {task.subtasks.length ? <TaskList tasks={task.subtasks} showProject={false} /> : <EmptyState title="No subtasks">Split the task when both of you work on parts of it.</EmptyState>}
            </Panel>
          )}
          <Panel title="Comments">
            {task.comments.length > 0 && (
              <ol className="mb-5 space-y-4">
                {task.comments.map((item) => (
                  <li key={item.id}>
                    <p className="text-xs text-faint">
                      {item.user.name}, {formatTimestamp(item.createdAt)}
                    </p>
                    <p className="mt-0.5 text-sm break-words whitespace-pre-line">{item.body}</p>
                  </li>
                ))}
              </ol>
            )}
            <CommentForm taskId={id} />
          </Panel>
        </div>
        <Panel title="Schedule" className="h-fit">
          <Details
            items={[
              { label: "Due", value: <DueDate due={task.dueDate} done={done} /> },
              { label: "Due date", value: task.dueDate && formatDay(task.dueDate) },
              { label: "Start", value: task.startDate && formatDay(task.startDate) },
              { label: "Finished", value: task.completedAt && formatTimestamp(task.completedAt) },
              { label: "Assigned to", value: task.assignee?.name ?? "Nobody yet" },
              { label: "Project", value: task.project ? <TextLink href={`/projects/${task.project.id}`}>{task.project.name}</TextLink> : "General task" },
              { label: "Estimated", value: task.estimatedMinutes === null ? null : formatMinutes(task.estimatedMinutes) },
              { label: "Spent", value: task.actualMinutes === null ? null : formatMinutes(task.actualMinutes) },
            ]}
          />
        </Panel>
      </div>
    </>
  );
}
