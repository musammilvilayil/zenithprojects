import type { Metadata } from "next";
import { BookOpenText, Plus, Upload } from "lucide-react";
import { AbstractTabs } from "@/components/abstracts/tabs";
import { EmptyState, LinkButton, PageHeader, Tag } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import type { Prisma } from "@/generated/prisma/client";
import { formatDay, today } from "@/lib/dates";
import { ABSTRACT_STATUS, ABSTRACT_STATUS_TONE, code, DIFFICULTY, options, parseCode, PROJECT_CATEGORY } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Abstract Manager" };

export default async function AbstractsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("abstracts.manage");
  const params = await searchParams;
  const q = params.q?.trim();
  const number = q ? parseCode("idea", q) : null;
  const status = oneOf(params.status, ABSTRACT_STATUS);
  const category = oneOf(params.category, PROJECT_CATEGORY);
  const difficulty = oneOf(params.difficulty, DIFFICULTY);
  const where: Prisma.AbstractWhereInput = {
    ...(status ? { status } : { status: { not: "ARCHIVED" } }),
    ...(category ? { category } : {}),
    ...(difficulty ? { difficulty } : {}),
    ...(params.tag ? { tags: { has: params.tag } } : {}),
    ...(q ? { OR: [{ title: contains(q) }, { abstract: contains(q) }, { problemStatement: contains(q) }, { tags: { has: q.toLowerCase() } }, { technologies: { has: q } }, ...(number ? [{ number }] : [])] } : {}),
  };
  const [total, tagged] = await Promise.all([db.abstract.count({ where }), db.abstract.findMany({ where: { status: { not: "ARCHIVED" } }, select: { tags: true }, take: 1000 })]);
  const tags = [...new Set(tagged.flatMap((item) => item.tags))].sort((a, b) => a.localeCompare(b)).slice(0, 200);
  const { page, pages, skip, take } = readPage(params, total);
  const ideas = await db.abstract.findMany({ where, orderBy: { number: "desc" }, skip, take, include: { _count: { select: { generated: true } } } });
  const filtered = Object.keys(params).some((key) => key !== "page");
  return (
    <>
      <PageHeader title="Abstract Manager" description="Reusable project ideas, kept apart from the documents they came from.">
        <LinkButton href="/abstracts/new" variant="outline">
          <Plus aria-hidden /> Add by hand
        </LinkButton>
        <LinkButton href="/abstracts/upload">
          <Upload aria-hidden /> Upload abstract
        </LinkButton>
      </PageHeader>
      <AbstractTabs active="ideas" />
      <Filters
        search="Search title, text, tag or technology"
        filters={[
          { name: "category", label: "Category", options: options(PROJECT_CATEGORY) },
          { name: "difficulty", label: "Difficulty", options: options(DIFFICULTY) },
          { name: "status", label: "Current ideas", options: options(ABSTRACT_STATUS) },
          ...(tags.length ? [{ name: "tag", label: "Tag", options: tags.map((tag) => ({ value: tag, label: tag })) }] : []),
        ]}
      />
      <DataTable
        caption="Ideas"
        rows={ideas}
        rowKey={(idea) => idea.id}
        href={(idea) => `/abstracts/${idea.id}`}
        empty={
          filtered ? (
            <EmptyState icon={BookOpenText} title="No ideas match these filters" />
          ) : (
            <EmptyState icon={BookOpenText} title="The library is empty" action={<LinkButton href="/abstracts/upload"><Upload aria-hidden /> Upload abstract</LinkButton>}>
              Upload an old project abstract. College and student details are left out, and the idea can be used again.
            </EmptyState>
          )
        }
        columns={[
          { key: "title", header: "Title", mobile: "title", className: "min-w-64", cell: (idea) => idea.title },
          { key: "code", header: "Code", mobile: "hidden", cell: (idea) => <span className="whitespace-nowrap text-muted-foreground">{code("idea", idea.number)}</span> },
          { key: "category", header: "Category", cell: (idea) => PROJECT_CATEGORY[idea.category] },
          { key: "difficulty", header: "Difficulty", cell: (idea) => DIFFICULTY[idea.difficulty] },
          { key: "tags", header: "Tags", mobile: "hidden", cell: (idea) => <span className="flex flex-wrap gap-1">{idea.tags.slice(0, 3).map((tag) => <Tag key={tag}>{tag}</Tag>)}</span> },
          { key: "used", header: "Times used", align: "right", cell: (idea) => idea._count.generated },
          { key: "status", header: "Status", cell: (idea) => <Tag tone={ABSTRACT_STATUS_TONE[idea.status]}>{ABSTRACT_STATUS[idea.status]}</Tag> },
          { key: "added", header: "Added", cell: (idea) => <span className="whitespace-nowrap">{formatDay(today(idea.createdAt))}</span> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "idea" : "ideas"} />
    </>
  );
}
