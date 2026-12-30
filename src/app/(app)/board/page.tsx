import type { Metadata } from "next";
import { Plus, SquareKanban } from "lucide-react";
import Link from "next/link";
import type { BoardLane } from "@/components/board";
import { EmptyState, LinkButton, Money, Notice, PageHeader, Tag } from "@/components/common";
import { Filters, ViewSwitch } from "@/components/filters";
import { Deadline } from "@/components/projects/list";
import { PipelineBoard, type PipelineCard } from "@/components/projects/pipeline-board";
import { relativeDay, toDay, today } from "@/lib/dates";
import { code, OPEN_LEAD_STATUSES } from "@/lib/labels";
import { toRupeeInput } from "@/lib/money";
import { stageOf } from "@/lib/pipeline";
import { requireUser } from "@/server/auth/session";
import { leadWhere, partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";
import type { Search } from "@/server/list";
import { convertDefaults, projectWhere } from "@/server/projects/view";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "Board" };

const LIMIT = 500;
const NO_COLLEGE = "none";
const college = { select: { id: true, name: true } };

/** Enquiries and projects together, in the order a job moves. One row for each college, or everything at once. */
export default async function BoardPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("projects.manage");
  const { q, college: collegeId, partner, view } = await searchParams;
  const params = { q, college: collegeId, partner };
  const together = view === "all";
  const { deadlineWarningDays } = await getBusiness();
  const [leads, projects, partners, chosen] = await Promise.all([
    db.lead.findMany({ where: { AND: [leadWhere(params), { project: null, status: { in: [...OPEN_LEAD_STATUSES, "CONFIRMED"] } }] }, include: { college, client: { select: { name: true } } }, orderBy: { number: "desc" }, take: LIMIT }),
    db.project.findMany({ where: { AND: [projectWhere(params, deadlineWarningDays), { status: { not: "CANCELLED" } }] }, include: { college, client: { select: { name: true } } }, orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { number: "desc" }], take: LIMIT }),
    partnerOptions(),
    collegeId ? db.college.findUnique({ where: { id: collegeId }, select: { name: true } }) : null,
  ]);
  const book = await loadBook(db, projects.map((project) => project.id));
  const now = today();

  const colleges = new Map<string, { name: string; open: number; due: bigint }>();
  const place = (item: { id: string; name: string } | null, open: boolean, due: bigint) => {
    const key = item?.id ?? NO_COLLEGE;
    const row = colleges.get(key) ?? { name: item?.name ?? "No college", open: 0, due: 0n };
    colleges.set(key, { name: row.name, open: row.open + (open ? 1 : 0), due: row.due + due });
    return key;
  };

  const cards: PipelineCard[] = [
    ...leads.map((lead): PipelineCard => ({
      kind: "lead",
      id: lead.id,
      column: "ENQUIRY",
      name: lead.clientName,
      lane: place(lead.college, true, 0n),
      lead: convertDefaults(lead),
      body: (
        <div className="pr-6">
          <Link href={`/enquiries/${lead.id}`} draggable={false} className="block text-sm font-medium break-words hover:underline">
            {lead.clientName}
          </Link>
          {together && lead.college && <p className="mt-0.5 text-xs text-faint">{lead.college.name}</p>}
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{lead.projectTitle || lead.requirements || "No requirements yet"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground empty:hidden">
            {lead.ideaStage === "NEEDS_IDEA" && <Tag tone="warning">Needs an idea</Tag>}
            {lead.quotedPaise !== null && (
              <span>
                <Money value={lead.quotedPaise} /> quoted
              </span>
            )}
            {lead.neededBy && <span>Needed {relativeDay(toDay(lead.neededBy), now)}</span>}
          </div>
        </div>
      ),
    })),
    ...projects.map((project): PipelineCard => {
      const { costs, outstanding } = projectPosition(book, project.id);
      const paid = costs.collected > 0n;
      const column = stageOf(project.status, paid);
      return {
        kind: "project",
        id: project.id,
        column,
        name: project.name,
        lane: place(project.college, column !== "HANDED_OVER", outstanding),
        status: project.status,
        paid,
        due: toRupeeInput(outstanding),
        body: (
          <div className="pr-6">
            <Link href={`/projects/${project.id}`} draggable={false} className="block text-sm font-medium break-words hover:underline">
              {project.name}
            </Link>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {code("project", project.number)}, {project.client.name}
            </p>
            {together && project.college && <p className="mt-0.5 text-xs text-faint">{project.college.name}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {paid && (
                <span>
                  <Money value={costs.collected} /> paid
                </span>
              )}
              {outstanding > 0n ? (
                <span className={column === "HANDED_OVER" ? "text-warning" : undefined}>
                  <Money value={outstanding} /> to collect
                </span>
              ) : (
                paid && <Tag tone="success">Fully paid</Tag>
              )}
              {project.deadline && column !== "HANDED_OVER" && <Deadline deadline={project.deadline} status={project.status} warnDays={deadlineWarningDays} now={now} />}
            </div>
          </div>
        ),
      };
    }),
  ];

  const lanes: BoardLane[] = [...colleges]
    .sort(([a, x], [b, y]) => Number(a === NO_COLLEGE) - Number(b === NO_COLLEGE) || y.open - x.open || x.name.localeCompare(y.name))
    .map(([key, row]) => ({
      key,
      name: row.name,
      title: key === NO_COLLEGE ? row.name : <Link href={`/colleges/${key}`} className="hover:underline">{row.name}</Link>,
      note: (
        <>
          {row.open} open{row.due > 0n && <>, <Money value={row.due} /> to collect</>}
        </>
      ),
    }));

  return (
    <>
      <PageHeader title="Board" description="Drag a card to its next step. On a phone, hold the card first, or use its arrow.">
        <ViewSwitch views={[{ value: "college", label: "By college" }, { value: "all", label: "All together" }]} />
        <LinkButton href="/enquiries/new">
          <Plus aria-hidden /> New enquiry
        </LinkButton>
      </PageHeader>
      <Filters
        search="Search name, project or college"
        keep={["view"]}
        filters={[
          { name: "college", label: "College", source: "colleges", current: chosen?.name },
          { name: "partner", label: "Handled by", options: partners },
        ]}
      />
      {(leads.length === LIMIT || projects.length === LIMIT) && <Notice className="mb-4">Only the first {LIMIT} are shown here. Choose a college to see all of its work.</Notice>}
      {cards.length ? (
        <PipelineBoard cards={cards} lanes={together ? undefined : lanes} />
      ) : Object.values(params).some(Boolean) ? (
        <EmptyState icon={SquareKanban} title="Nothing matches these filters" />
      ) : (
        <EmptyState
          icon={SquareKanban}
          title="Nothing on the board yet"
          action={
            <>
              <LinkButton href="/enquiries/new">
                <Plus aria-hidden /> New enquiry
              </LinkButton>
              <LinkButton href="/projects/new" variant="outline">
                New project
              </LinkButton>
            </>
          }
        >
          Every enquiry and project appears here under its college, from the first question to the handover.
        </EmptyState>
      )}
    </>
  );
}
