import { EmptyState, Money, Tag } from "@/components/common";
import { DataTable } from "@/components/data-table";
import type { Prisma } from "@/generated/prisma/client";
import { relativeDay, toDay, today, type Day } from "@/lib/dates";
import { CLOSED_PROJECT_STATUSES, code, PROJECT_STATUS, PROJECT_STATUS_TONE } from "@/lib/labels";
import { cn } from "@/lib/cn";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";

/** "In 3 days" in amber, "5 days ago" in red. Finished work is never late. */
export function Deadline({ deadline, status, warnDays, now = today() }: { deadline: Date | null; status: string; warnDays: number; now?: Day }) {
  if (!deadline) return <span className="text-faint">—</span>;
  const day = toDay(deadline);
  const closed = (CLOSED_PROJECT_STATUSES as readonly string[]).includes(status);
  const soon = new Date(`${now}T00:00:00.000Z`).getTime() + warnDays * 86_400_000 >= deadline.getTime();
  return (
    <span title={day} className={cn("whitespace-nowrap", !closed && (day < now ? "text-danger" : soon && "text-warning"))}>
      {!closed && day < now && <span className="sr-only">Overdue: </span>}
      {relativeDay(day, now)}
    </span>
  );
}

/** A short project table for client, college and referral pages. */
export async function ProjectMiniList({ where, empty }: { where: Prisma.ProjectWhereInput; empty: string }) {
  const projects = await db.project.findMany({ where, orderBy: { number: "desc" }, take: 100, include: { client: { select: { name: true } } } });
  const book = await loadBook(db, projects.map((project) => project.id));
  return (
    <DataTable
      caption="Projects"
      rows={projects}
      rowKey={(project) => project.id}
      href={(project) => `/projects/${project.id}`}
      empty={<EmptyState title="No projects yet">{empty}</EmptyState>}
      columns={[
        { key: "name", header: "Project", cell: (project) => project.name, mobile: "title" },
        { key: "code", header: "Code", cell: (project) => code("project", project.number), mobile: "hidden" },
        { key: "client", header: "Client", cell: (project) => project.client.name },
        { key: "status", header: "Status", cell: (project) => <Tag tone={PROJECT_STATUS_TONE[project.status]}>{PROJECT_STATUS[project.status]}</Tag> },
        { key: "deadline", header: "Deadline", cell: (project) => <Deadline deadline={project.deadline} status={project.status} warnDays={7} /> },
        { key: "agreed", header: "Agreed", align: "right", cell: (project) => <Money value={project.agreedPaise} /> },
        { key: "due", header: "Outstanding", align: "right", cell: (project) => <Money value={projectPosition(book, project.id).outstanding} /> },
      ]}
    />
  );
}
