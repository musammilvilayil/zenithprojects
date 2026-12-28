import type { Metadata } from "next";
import { ListChecks, Plus } from "lucide-react";
import Link from "next/link";
import { setTaskStatus } from "@/actions/projects";
import { Board } from "@/components/board";
import { EmptyState, LinkButton, PageHeader, Panel, Tag } from "@/components/common";
import { Filters, Pagination, ViewSwitch } from "@/components/filters";
import { TaskCalendar } from "@/components/tasks/calendar";
import { DueDate, TaskList, taskInclude } from "@/components/tasks/list";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayStart, fromDay, toDay, today } from "@/lib/dates";
import { options, PRIORITY, PRIORITY_TONE, TASK_STATUS } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Tasks and deadlines" };

const VIEWS = { today: "Today", list: "All tasks", board: "Board", calendar: "Calendar" };
const PER_COLUMN = 60;
const order: Prisma.ProjectTaskOrderByWithRelationInput[] = [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { number: "asc" }];

export default async function TasksPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser("projects.manage");
  const params = await searchParams;
  const view = oneOf(params.view, VIEWS) ?? "today";
  const now = today();
  const status = oneOf(params.status, TASK_STATUS);
  const priority = oneOf(params.priority, PRIORITY);
  const open = { status: { not: "COMPLETED" as const } };
  const base: Prisma.ProjectTaskWhereInput = {
    OR: [{ projectId: null }, { project: { archivedAt: null, status: { not: "CANCELLED" } } }],
    ...(params.partner === "none" ? { assigneeId: null } : params.partner ? { assigneeId: params.partner } : {}),
    ...(priority ? { priority } : {}),
    ...(params.project ? { projectId: params.project } : {}),
    ...(params.q?.trim() ? { AND: [{ OR: [{ title: contains(params.q.trim()) }, { project: { name: contains(params.q.trim()) } }] }] } : {}),
  };
  const [partners, project] = await Promise.all([partnerOptions(), params.project ? db.project.findUnique({ where: { id: params.project }, select: { name: true } }) : null]);

  return (
    <>
      <PageHeader title="Tasks and deadlines" description="What each of you has to do, and by when.">
        <ViewSwitch views={Object.entries(VIEWS).map(([value, label]) => ({ value, label }))} />
        <LinkButton href="/tasks/new">
          <Plus aria-hidden /> New task
        </LinkButton>
      </PageHeader>
      <Filters
        search={view === "calendar" ? undefined : "Search task or project"}
        keep={["view", "month"]}
        filters={[
          { name: "partner", label: "Both partners", options: [...partners, { value: "none", label: "Not assigned" }] },
          { name: "project", label: "Project", source: "projects", current: project?.name },
          ...(view === "calendar" ? [] : [{ name: "priority", label: "Priority", options: options(PRIORITY) }]),
          ...(view === "list" ? [{ name: "status", label: "Open tasks", options: [...options(TASK_STATUS), { value: "ALL", label: "Every status" }] }] : []),
        ]}
      />
      {view === "today" && <Today base={base} now={now} name={user.name} params={params} />}
      {view === "list" && <All where={{ ...base, ...(status ? { status } : params.status === "ALL" ? {} : open) }} params={params} />}
      {view === "board" && <Columns base={base} now={now} />}
      {view === "calendar" && <TaskCalendar month={params.month} partnerId={params.partner} projectId={params.project} params={params} />}
    </>
  );
}

async function Today({ base, now, name, params }: { base: Prisma.ProjectTaskWhereInput; now: string; name: string; params: Search }) {
  const open = { ...base, status: { not: "COMPLETED" as const } };
  const find = (dueDate: Prisma.ProjectTaskWhereInput["dueDate"], extra: Prisma.ProjectTaskWhereInput = {}) => db.projectTask.findMany({ where: { ...open, dueDate, ...extra }, include: taskInclude, orderBy: order, take: 100 });
  const [late, due, week, undated, blocked, doneToday] = await Promise.all([
    find({ lt: fromDay(now) }),
    find(fromDay(now)),
    find({ gt: fromDay(now), lte: fromDay(addDays(now, 7)) }),
    find(null, { status: { in: ["IN_PROGRESS", "REVIEW"] } }),
    db.projectTask.count({ where: { ...base, status: "BLOCKED" } }),
    db.projectTask.count({ where: { ...base, status: "COMPLETED", completedAt: { gte: dayStart(now) } } }),
  ]);
  const filters = (["q", "partner", "project", "priority"] as const).flatMap((key) => (params[key]?.trim() ? [[key, params[key]!]] : []));
  if (!late.length && !due.length && !week.length && !undated.length && filters.length) {
    return (
      <div className="rounded-xl border bg-surface">
        <EmptyState icon={ListChecks} title="No match due in the next week" action={<LinkButton href={`/tasks?${new URLSearchParams([["view", "list"], ...filters])}`} variant="outline">Look in all tasks</LinkButton>}>
          This view only covers late tasks and the next 7 days.
        </EmptyState>
      </div>
    );
  }
  if (!late.length && !due.length && !week.length && !undated.length) {
    return (
      <div className="rounded-xl border bg-surface">
        <EmptyState icon={ListChecks} title={`Nothing due in the next week, ${name.split(" ")[0]}`} action={<LinkButton href="/tasks/new" variant="outline"><Plus aria-hidden /> New task</LinkButton>}>
          Tasks with a due date show up here, late ones first.
        </EmptyState>
      </div>
    );
  }
  const sections = [
    { title: "Overdue", tasks: late, tone: "danger" as const },
    { title: "Due today", tasks: due, tone: "warning" as const },
    { title: "Next 7 days", tasks: week, tone: "neutral" as const },
    { title: "In progress, no due date", tasks: undated, tone: "neutral" as const },
  ].filter((section) => section.tasks.length);
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        {late.length} overdue, {due.length} due today, {blocked} blocked, {doneToday} finished today.
      </p>
      {sections.map((section) => (
        <Panel key={section.title} title={section.title} action={<Tag tone={section.tone}>{section.tasks.length}</Tag>}>
          <TaskList tasks={section.tasks} />
        </Panel>
      ))}
    </div>
  );
}

async function All({ where, params }: { where: Prisma.ProjectTaskWhereInput; params: Search }) {
  const total = await db.projectTask.count({ where });
  const { page, pages, skip, take } = readPage(params, total);
  const tasks = await db.projectTask.findMany({ where, include: taskInclude, orderBy: order, skip, take });
  return (
    <>
      <div className="rounded-xl border bg-surface px-4 sm:px-5">
        {tasks.length ? <TaskList tasks={tasks} /> : <EmptyState icon={ListChecks} title="No tasks match">Change the filters, or add a task.</EmptyState>}
      </div>
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "task" : "tasks"} />
    </>
  );
}

async function Columns({ base, now }: { base: Prisma.ProjectTaskWhereInput; now: string }) {
  const statuses = Object.keys(TASK_STATUS) as (keyof typeof TASK_STATUS)[];
  const [groups, counts] = await Promise.all([
    Promise.all(statuses.map((status) => db.projectTask.findMany({ where: { ...base, status }, include: taskInclude, orderBy: status === "COMPLETED" ? { completedAt: "desc" } : order, take: PER_COLUMN }))),
    db.projectTask.groupBy({ by: ["status"], where: base, _count: true }),
  ]);
  return (
    <Board
      move={setTaskStatus}
      columns={statuses.map((key) => ({ key, label: TASK_STATUS[key] }))}
      more={Object.fromEntries(counts.filter((item) => item._count > PER_COLUMN).map((item) => [item.status, { count: item._count - PER_COLUMN, href: `/tasks?view=list&status=${item.status}` }]))}
      cards={groups.flat().map((task) => ({
        id: task.id,
        column: task.status,
        name: task.title,
        body: (
          <>
            <Link href={`/tasks/${task.id}`} className="text-sm font-medium break-words hover:underline">
              {task.title}
            </Link>
            {task.project && <p className="mt-0.5 text-xs text-muted-foreground">{task.project.name}</p>}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {task.dueDate && <DueDate due={task.dueDate} done={task.status === "COMPLETED"} now={now} />}
              {task.assignee && <span>{task.assignee.name}</span>}
              {task.status !== "COMPLETED" && (task.priority === "URGENT" || task.priority === "HIGH") && <Tag tone={PRIORITY_TONE[task.priority]}>{PRIORITY[task.priority]}</Tag>}
            </div>
          </>
        ),
      }))}
    />
  );
}
