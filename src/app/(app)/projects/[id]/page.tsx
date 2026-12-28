import type { Metadata } from "next";
import { Pencil } from "lucide-react";
import { notFound } from "next/navigation";
import { archiveProject, setProjectStatus } from "@/actions/projects";
import { ActivityList } from "@/components/activity-list";
import { Details, EmptyState, LinkButton, LinkTabs, Money, Notice, PageHeader, Panel, ProgressBar, Stat, Tag, TextLink } from "@/components/common";
import { DocumentsPanel } from "@/components/documents/panel";
import { ExpenseDialog, PaymentDialog } from "@/components/finance/dialogs";
import { Milestones, ProgressControl } from "@/components/projects/controls";
import { FinanceTab } from "@/components/projects/finance-tab";
import { RecordMenu } from "@/components/record-menu";
import { StatusSelect } from "@/components/status-select";
import { TaskList, taskInclude, type TaskRow } from "@/components/tasks/list";
import { TaskDialog } from "@/components/tasks/task-form";
import { daysBetween, formatDay, relativeDay, toDay, today } from "@/lib/dates";
import { CLOSED_PROJECT_STATUSES, code, options, PRIORITY, PRIORITY_TONE, PROJECT_CATEGORY, PROJECT_STATUS, PROJECT_STATUS_TONE, PROJECT_TYPE, REFERRAL_SOURCE } from "@/lib/labels";
import { formatBps, toRupeeInput } from "@/lib/money";
import { formatMinutes, formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";
import { oneOf, type Search } from "@/server/list";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "Project" };

const TABS = { overview: "Overview", tasks: "Tasks", finance: "Finance", documents: "Documents", activity: "Activity", team: "Team" };

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  await requireUser("projects.manage");
  const { id } = await params;
  const tab = oneOf((await searchParams).tab, TABS) ?? "overview";
  const [project, { deadlineWarningDays }, partners] = await Promise.all([
    db.project.findUnique({
      where: { id },
      include: {
        client: true,
        college: true,
        department: true,
        referral: true,
        lead: { select: { id: true, number: true } },
        allocations: { include: { partner: true }, orderBy: { partner: { position: "asc" } } },
        milestones: { orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] },
        _count: { select: { tasks: { where: { status: { not: "COMPLETED" } } }, documents: { where: { status: "READY", archivedAt: null } } } },
      },
    }),
    getBusiness(),
    partnerOptions(),
  ]);
  if (!project) notFound();
  const book = await loadBook(db, [id]);
  const position = projectPosition(book, id);
  const now = today();
  const closed = (CLOSED_PROJECT_STATUSES as readonly string[]).includes(project.status);
  const deadline = project.deadline ? toDay(project.deadline) : null;
  const late = !closed && deadline !== null && deadline < now;
  const soon = !closed && deadline !== null && !late && daysBetween(now, deadline) <= deadlineWarningDays;
  const spent = position.costs.hardwareCost + position.costs.otherExpense + position.costs.otherCost;
  const reference = { id, name: project.name };

  return (
    <>
      <PageHeader
        title={project.name}
        back={{ href: "/projects", label: "Projects" }}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{code("project", project.number)}</span>
            <Tag tone={PROJECT_STATUS_TONE[project.status]}>{PROJECT_STATUS[project.status]}</Tag>
            {!closed && <Tag tone={PRIORITY_TONE[project.priority]}>{PRIORITY[project.priority]} priority</Tag>}
            {project.archivedAt && <Tag>Archived</Tag>}
          </>
        }
      >
        <StatusSelect id={id} value={project.status} options={options(PROJECT_STATUS)} action={setProjectStatus} label="Project status" />
        <LinkButton href={`/projects/${id}/edit`} variant="outline">
          <Pencil aria-hidden /> Edit
        </LinkButton>
        <RecordMenu id={id} name={project.name} archived={!!project.archivedAt} archive={archiveProject} backTo="/projects" archiveNote="It leaves the project list. Its payments, expenses and profit stay in every total. Projects are never deleted, so the accounts always add up." />
      </PageHeader>

      {(late || soon) && (
        <Notice tone={late ? "danger" : "warning"} className="mb-5">
          {late ? `The deadline was ${formatDay(deadline)}, ${relativeDay(deadline!, now).toLowerCase()}.` : `The deadline is ${relativeDay(deadline!, now).toLowerCase()}, on ${formatDay(deadline)}.`}
        </Notice>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Agreed" value={<Money value={project.agreedPaise} />} />
        <Stat label="Collected" value={<Money value={position.costs.collected} />} />
        <Stat label="Outstanding" value={<Money value={position.outstanding} />} tone={position.outstanding > 0n ? "warning" : undefined} />
        <Stat label="Spent on it" value={<Money value={spent} />} />
        <Stat label="Profit so far" value={<Money value={position.distributable} signed />} hint="From money received" />
      </div>

      <LinkTabs
        label="Project sections"
        active={tab}
        items={Object.entries(TABS).map(([key, label]) => ({ key, label, href: key === "overview" ? `/projects/${id}` : `/projects/${id}?tab=${key}`, count: key === "tasks" ? project._count.tasks : key === "documents" ? project._count.documents : undefined }))}
      />

      {tab === "overview" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <Panel title="About">
              <Details
                items={[
                  { label: "Description", value: project.description, full: true },
                  { label: "Category", value: PROJECT_CATEGORY[project.category] },
                  { label: "Type", value: PROJECT_TYPE[project.projectType] },
                  { label: "GitHub", value: project.githubUrl && <ExternalLink href={project.githubUrl} /> },
                  { label: "Demo", value: project.demoUrl && <ExternalLink href={project.demoUrl} /> },
                  { label: "Notes", value: project.notes, full: true },
                ]}
              />
            </Panel>
            <Panel title="Milestones">
              <Milestones
                projectId={id}
                items={project.milestones.map((item) => {
                  const due = item.dueDate ? toDay(item.dueDate) : null;
                  return { id: item.id, title: item.title, done: !!item.completedAt, due: due && relativeDay(due, now), tone: due ? (due < now ? "late" : daysBetween(now, due) <= deadlineWarningDays ? "soon" : null) : null };
                })}
              />
            </Panel>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <Panel title="Progress">
              <ProgressControl id={id} progress={project.progress} auto={project.autoProgress} />
            </Panel>
            <Panel title="Quick actions">
              <div className="flex flex-wrap gap-2">
                <PaymentDialog project={reference} amount={position.outstanding > 0n ? toRupeeInput(position.outstanding) : ""} type={position.costs.collected > 0n ? "SECOND_INSTALLMENT" : "ADVANCE"} />
                <ExpenseDialog project={reference} partners={partners} />
                <TaskDialog projectId={id} partners={partners} variant="outline" />
              </div>
            </Panel>
            <Panel title="Dates">
              <Details
                items={[
                  { label: "Confirmed", value: formatDay(project.confirmedOn) },
                  { label: "Started", value: project.startDate && formatDay(project.startDate) },
                  { label: "Deadline", value: deadline && <span className={late ? "text-danger" : soon ? "text-warning" : undefined}>{formatDay(deadline)}</span> },
                  { label: "Presentation", value: project.presentationDate && formatDay(project.presentationDate) },
                  ...(project.completedOn ? [{ label: "Finished", value: formatDay(project.completedOn) }] : []),
                ]}
              />
            </Panel>
            <Panel title="Client and referral">
              <Details
                columns={1}
                items={[
                  { label: "Client", value: <TextLink href={`/clients/${project.client.id}`}>{project.client.name}</TextLink> },
                  { label: "Phone", value: project.client.phone && <a href={`tel:${project.client.phone}`}>{formatPhone(project.client.phone)}</a> },
                  { label: "College", value: project.college && <TextLink href={`/colleges/${project.college.id}`}>{project.college.name}</TextLink> },
                  { label: "Department and course", value: [project.department?.name, project.course, project.academicYear].filter(Boolean).join(", ") },
                  { label: "Came through", value: project.referral ? <TextLink href={`/referrals/${project.referral.id}`}>{project.referral.name}</TextLink> : REFERRAL_SOURCE[project.referralSource] },
                  ...(project.lead ? [{ label: "Original enquiry", value: <TextLink href={`/enquiries/${project.lead.id}`}>{code("lead", project.lead.number)}</TextLink> }] : []),
                ]}
              />
            </Panel>
          </div>
        </div>
      )}
      {tab === "tasks" && <TasksTab projectId={id} partners={partners} />}
      {tab === "finance" && <FinanceTab project={project} book={book} position={position} />}
      {tab === "documents" && (
        <Panel>
          <DocumentsPanel where={{ projectId: id }} links={{ projectId: id, clientId: project.clientId }} emptyText="Abstracts, reports, presentations and source files for this project." />
        </Panel>
      )}
      {tab === "activity" && (
        <Panel title="Activity" description="Every change to this project and its money">
          <ActivityList items={await db.activityLog.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" }, take: 150, include: { user: { select: { name: true } } } })} empty="Changes to this project appear here." />
        </Panel>
      )}
      {tab === "team" && (
        <TeamTab
          projectId={id}
          members={project.allocations.map((row) => ({ id: row.partnerId, name: row.partner.name, phone: row.partner.phone, assigned: row.assigned, share: formatBps(row.shareBps), hardware: project.hardwareCostRule === "SEPARATE_RATIO" ? formatBps(row.hardwareBps) : null }))}
        />
      )}
    </>
  );
}

function ExternalLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="break-all underline decoration-input underline-offset-4 hover:decoration-gold">
      {href.replace(/^https?:\/\/(www\.)?/, "")}
    </a>
  );
}

async function TasksTab({ projectId, partners }: { projectId: string; partners: Awaited<ReturnType<typeof partnerOptions>> }) {
  const tasks = await db.projectTask.findMany({ where: { projectId }, include: taskInclude, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { number: "asc" }], take: 500 });
  const nested = Map.groupBy(tasks.filter((task) => task.parentId), (task: TaskRow) => task.parentId!);
  const top = tasks.filter((task) => !task.parentId);
  const open = top.filter((task) => task.status !== "COMPLETED");
  const done = top.filter((task) => task.status === "COMPLETED");
  return (
    <Panel title="Tasks" action={<TaskDialog projectId={projectId} partners={partners} />}>
      {top.length ? <TaskList tasks={[...open, ...done]} nested={nested} showProject={false} /> : <EmptyState title="No tasks yet">Break the work into steps, give each a due date and assign it.</EmptyState>}
    </Panel>
  );
}

async function TeamTab({ projectId, members }: { projectId: string; members: { id: string; name: string; phone: string | null; assigned: boolean; share: string; hardware: string | null }[] }) {
  const tasks = await db.projectTask.findMany({ where: { projectId }, select: { assigneeId: true, status: true, estimatedMinutes: true, actualMinutes: true } });
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {members.map((member) => {
        const mine = tasks.filter((task) => task.assigneeId === member.id);
        const done = mine.filter((task) => task.status === "COMPLETED").length;
        const total = (key: "estimatedMinutes" | "actualMinutes") => mine.reduce((minutes, task) => minutes + (task[key] ?? 0), 0);
        return (
          <Panel key={member.id} title={member.name} action={<Tag tone={member.assigned ? "success" : "neutral"}>{member.assigned ? "Working on it" : "Not assigned"}</Tag>}>
            <Details
              items={[
                { label: "Profit share", value: member.share },
                ...(member.hardware ? [{ label: "Part of hardware costs", value: member.hardware }] : []),
                { label: "Tasks finished", value: `${done} of ${mine.length}` },
                { label: "Hours spent", value: total("actualMinutes") ? formatMinutes(total("actualMinutes")) : "None recorded" },
                { label: "Hours estimated", value: total("estimatedMinutes") ? formatMinutes(total("estimatedMinutes")) : "None recorded" },
                { label: "Phone", value: member.phone && formatPhone(member.phone) },
              ]}
            />
            {mine.length > 0 && (
              <div className="mt-4">
                <ProgressBar value={Math.round((done / mine.length) * 100)} label={`${member.name}'s finished tasks`} />
              </div>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
