import type { Metadata } from "next";
import { FolderKanban, Plus } from "lucide-react";
import Link from "next/link";
import { setProjectStatus } from "@/actions/projects";
import { Board } from "@/components/board";
import { EmptyState, LinkButton, Money, PageHeader, ProgressBar, Tag } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { Filters, Pagination, ViewSwitch } from "@/components/filters";
import { Deadline } from "@/components/projects/list";
import type { Prisma } from "@/generated/prisma/client";
import { today } from "@/lib/dates";
import { CLOSED_PROJECT_STATUSES, code, options, PRIORITY, PRIORITY_TONE, PROJECT_CATEGORY, PROJECT_STATUS, PROJECT_STATUS_TONE, PROJECT_TYPE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";
import { readPage, type Search } from "@/server/list";
import { projectWhere } from "@/server/projects/view";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "Projects" };

const include = { client: { select: { name: true } }, college: { select: { name: true } } };
const PER_COLUMN = 50;

const SORTS: Record<string, Prisma.ProjectOrderByWithRelationInput[]> = {
  deadline: [{ deadline: { sort: "asc", nulls: "last" } }, { number: "desc" }],
  newest: [{ number: "desc" }],
  value: [{ agreedPaise: "desc" }],
  priority: [{ priority: "asc" }, { deadline: { sort: "asc", nulls: "last" } }],
};

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("projects.manage");
  const params = await searchParams;
  const board = params.view === "board";
  const { deadlineWarningDays } = await getBusiness();
  const where = projectWhere(board ? { ...params, status: undefined } : params, deadlineWarningDays);
  const [total, partners, college, referral] = await Promise.all([
    db.project.count({ where }),
    partnerOptions(),
    params.college ? db.college.findUnique({ where: { id: params.college }, select: { name: true } }) : null,
    params.referral ? db.referral.findUnique({ where: { id: params.referral }, select: { name: true } }) : null,
  ]);
  const { page, pages, skip, take } = readPage(params, total);
  const now = today();
  const orderBy = SORTS[params.sort ?? ""] ?? SORTS.newest;
  const statuses = Object.keys(PROJECT_STATUS) as (keyof typeof PROJECT_STATUS)[];
  const projects = board ? (await Promise.all(statuses.map((status) => db.project.findMany({ where: { AND: [where, { status }] }, include, orderBy: SORTS.deadline, take: PER_COLUMN })))).flat() : await db.project.findMany({ where, include, orderBy, skip, take });
  const counts = board ? await db.project.groupBy({ by: ["status"], where, _count: true }) : [];
  const book = await loadBook(db, projects.map((project) => project.id));
  const filtered = Object.keys(params).some((key) => !["view", "page", "sort"].includes(key));
  const closed = (status: string) => (CLOSED_PROJECT_STATUSES as readonly string[]).includes(status);

  return (
    <>
      <PageHeader title="Projects" description="Confirmed work, its deadline and what is still to be paid.">
        <ViewSwitch views={[{ value: "table", label: "Table" }, { value: "board", label: "Board" }]} />
        <LinkButton href="/projects/new">
          <Plus aria-hidden /> New project
        </LinkButton>
      </PageHeader>
      <Filters
        search="Search project, client or college"
        keep={["view"]}
        filters={[
          ...(board ? [] : [{ name: "status", label: "Status", options: [{ value: "OPEN", label: "All active" }, ...options(PROJECT_STATUS)] }]),
          { name: "due", label: "Deadline", options: [{ value: "overdue", label: "Overdue" }, { value: "soon", label: `Next ${deadlineWarningDays} days` }, { value: "none", label: "No deadline set" }] },
          { name: "category", label: "Category", options: options(PROJECT_CATEGORY) },
          { name: "type", label: "Type", options: options(PROJECT_TYPE) },
          { name: "priority", label: "Priority", options: options(PRIORITY) },
          { name: "partner", label: "Partner", options: partners },
          { name: "college", label: "College", source: "colleges", current: college?.name },
          { name: "referral", label: "Referral person", source: "referrals", current: referral?.name },
          ...(board ? [] : [{ name: "sort", label: "Newest first", options: [{ value: "deadline", label: "Nearest deadline" }, { value: "priority", label: "Highest priority" }, { value: "value", label: "Highest value" }] }]),
          { name: "archived", label: "Current", options: [{ value: "yes", label: "Archived" }] },
        ]}
      />
      {board && total > 0 ? (
        <Board
          move={setProjectStatus}
          columns={statuses.map((key) => ({ key, label: PROJECT_STATUS[key] }))}
          more={Object.fromEntries(counts.filter((item) => item._count > PER_COLUMN).map((item) => [item.status, { count: item._count - PER_COLUMN, href: `/projects?status=${item.status}` }]))}
          cards={projects.map((project) => ({
            id: project.id,
            column: project.status,
            name: project.name,
            body: (
              <>
                <Link href={`/projects/${project.id}`} className="text-sm font-medium break-words hover:underline">
                  {project.name}
                </Link>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {code("project", project.number)}, {project.client.name}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {project.deadline && <Deadline deadline={project.deadline} status={project.status} warnDays={deadlineWarningDays} now={now} />}
                  {(project.priority === "URGENT" || project.priority === "HIGH") && !closed(project.status) && <Tag tone={PRIORITY_TONE[project.priority]}>{PRIORITY[project.priority]}</Tag>}
                </div>
                {projectPosition(book, project.id).outstanding > 0n && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    <Money value={projectPosition(book, project.id).outstanding} /> to collect
                  </p>
                )}
              </>
            ),
          }))}
        />
      ) : (
        <>
          <DataTable
            caption="Projects"
            rows={projects}
            rowKey={(project) => project.id}
            href={(project) => `/projects/${project.id}`}
            muted={(project) => project.status === "CANCELLED"}
            empty={
              filtered ? (
                <EmptyState icon={FolderKanban} title="No projects match these filters" />
              ) : (
                <EmptyState icon={FolderKanban} title="No projects yet" action={<><LinkButton href="/projects/new"><Plus aria-hidden /> New project</LinkButton><LinkButton href="/enquiries" variant="outline">Open enquiries</LinkButton></>}>
                  Convert a confirmed enquiry, or add a project directly.
                </EmptyState>
              )
            }
            columns={[
              { key: "name", header: "Project", mobile: "title", className: "min-w-48", cell: (project) => project.name },
              { key: "code", header: "Code", mobile: "hidden", cell: (project) => <span className="text-muted-foreground">{code("project", project.number)}</span> },
              { key: "client", header: "Client", cell: (project) => project.client.name },
              { key: "status", header: "Status", cell: (project) => <Tag tone={PROJECT_STATUS_TONE[project.status]}>{PROJECT_STATUS[project.status]}</Tag> },
              { key: "deadline", header: "Deadline", cell: (project) => <Deadline deadline={project.deadline} status={project.status} warnDays={deadlineWarningDays} now={now} /> },
              { key: "priority", header: "Priority", cell: (project) => <Tag tone={closed(project.status) ? "neutral" : PRIORITY_TONE[project.priority]}>{PRIORITY[project.priority]}</Tag> },
              { key: "progress", header: "Progress", mobile: "hidden", cell: (project) => <ProgressBar value={project.progress} label={`Progress of ${project.name}`} /> },
              { key: "agreed", header: "Agreed", align: "right", cell: (project) => <Money value={project.agreedPaise} /> },
              { key: "due", header: "Outstanding", align: "right", cell: (project) => <Money value={projectPosition(book, project.id).outstanding} /> },
            ]}
          />
          <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "project" : "projects"} />
        </>
      )}
    </>
  );
}
