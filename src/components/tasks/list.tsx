import { setTaskStatus } from "@/actions/projects";
import { Tag, TextLink } from "@/components/common";
import { StatusSelect } from "@/components/status-select";
import type { Prisma } from "@/generated/prisma/client";
import { cn } from "@/lib/cn";
import { relativeDay, toDay, today, type Day } from "@/lib/dates";
import { options, PRIORITY, PRIORITY_TONE, TASK_STATUS } from "@/lib/labels";

export const taskInclude = {
  project: { select: { id: true, name: true } },
  parent: { select: { id: true, title: true } },
  assignee: { select: { name: true } },
  checklist: { select: { done: true } },
  _count: { select: { subtasks: true, comments: true } },
} satisfies Prisma.ProjectTaskInclude;
export type TaskRow = Prisma.ProjectTaskGetPayload<{ include: typeof taskInclude }>;

export function DueDate({ due, done, now = today() }: { due: Date | null; done: boolean; now?: Day }) {
  if (!due) return <span className="text-faint">No date</span>;
  const day = toDay(due);
  return (
    <span className={cn("whitespace-nowrap", !done && (day < now ? "text-danger" : day === now && "text-warning"))}>
      {!done && day < now && "Overdue: "}
      {relativeDay(day, now)}
    </span>
  );
}

/** Compact task rows with a status control. Shared by the task page, the daily view and projects. */
export function TaskList({ tasks, showProject = true, nested }: { tasks: TaskRow[]; showProject?: boolean; nested?: Map<string, TaskRow[]> }) {
  const now = today();
  return (
    <ul className="divide-y">
      {tasks.map((task) => (
        <li key={task.id}>
          <Row task={task} now={now} showProject={showProject} />
          {nested?.get(task.id)?.map((child) => (
            <div key={child.id} className="border-l pl-3 sm:ml-4 sm:pl-4">
              <Row task={child} now={now} showProject={false} nestedRow />
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}

function Row({ task, now, showProject, nestedRow }: { task: TaskRow; now: Day; showProject: boolean; nestedRow?: boolean }) {
  const done = task.status === "COMPLETED";
  const steps = task.checklist.filter((item) => item.done).length;
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <TextLink href={`/tasks/${task.id}`} className={cn("text-sm font-medium break-words no-underline hover:underline", done && "text-faint line-through")}>
          {task.title}
        </TextLink>
        <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <DueDate due={task.dueDate} done={done} now={now} />
          <span>{task.assignee?.name ?? "Not assigned"}</span>
          {showProject && task.project && <TextLink href={`/projects/${task.project.id}?tab=tasks`}>{task.project.name}</TextLink>}
          {task.parent && !nestedRow && <span>Part of {task.parent.title}</span>}
          {task.checklist.length > 0 && (
            <span>
              {steps} of {task.checklist.length} steps
            </span>
          )}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {!done && (task.priority === "URGENT" || task.priority === "HIGH") && <Tag tone={PRIORITY_TONE[task.priority]}>{PRIORITY[task.priority]}</Tag>}
        <StatusSelect id={task.id} value={task.status} options={options(TASK_STATUS)} action={setTaskStatus} label={`Status of ${task.title}`} />
      </div>
    </div>
  );
}
