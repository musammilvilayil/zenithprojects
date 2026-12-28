import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { AbstractTabs } from "@/components/abstracts/tabs";
import { EmptyState, LinkButton, PageHeader, Tag } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import type { Prisma } from "@/generated/prisma/client";
import { formatDay, today } from "@/lib/dates";
import { code, GENERATED_STATUS, GENERATION_MODE, options, parseCode } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Zenith abstracts" };

export default async function GeneratedPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("abstracts.manage");
  const params = await searchParams;
  const q = params.q?.trim();
  const number = q ? parseCode("generated", q) : null;
  const status = oneOf(params.status, GENERATED_STATUS);
  const where: Prisma.GeneratedAbstractWhereInput = {
    ...(status ? { status } : {}),
    ...(params.project ? { projectId: params.project } : {}),
    ...(q ? { OR: [{ title: contains(q) }, { project: { name: contains(q) } }, ...(number ? [{ number }] : [])] } : {}),
  };
  const [total, project] = await Promise.all([db.generatedAbstract.count({ where }), params.project ? db.project.findUnique({ where: { id: params.project }, select: { name: true } }) : null]);
  const { page, pages, skip, take } = readPage(params, total);
  const rows = await db.generatedAbstract.findMany({ where, orderBy: { number: "desc" }, skip, take, include: { project: { select: { name: true } }, createdBy: { select: { name: true } } } });
  return (
    <>
      <PageHeader title="Abstract Manager" description="Documents made with your template, ready to edit and send." />
      <AbstractTabs active="generated" />
      <Filters search="Search title or project" filters={[{ name: "status", label: "Status", options: options(GENERATED_STATUS) }, { name: "project", label: "Project", source: "projects", current: project?.name }]} />
      <DataTable
        caption="Zenith abstracts"
        rows={rows}
        rowKey={(row) => row.id}
        href={(row) => `/abstracts/generated/${row.id}`}
        empty={<EmptyState icon={FileText} title="No abstracts here yet" action={<LinkButton href="/abstracts" variant="outline">Open the idea library</LinkButton>}>Open an idea and choose Create Zenith abstract.</EmptyState>}
        columns={[
          { key: "title", header: "Title", mobile: "title", className: "min-w-64", cell: (row) => row.title },
          { key: "code", header: "Code", mobile: "hidden", cell: (row) => <span className="whitespace-nowrap text-muted-foreground">{code("generated", row.number)}</span> },
          { key: "project", header: "Project", cell: (row) => row.project?.name ?? <span className="text-faint">—</span> },
          { key: "mode", header: "Wording", cell: (row) => GENERATION_MODE[row.mode] },
          { key: "status", header: "Status", cell: (row) => <Tag tone={row.status === "FINAL" ? "success" : "neutral"}>{GENERATED_STATUS[row.status]}</Tag> },
          { key: "by", header: "Made by", mobile: "hidden", cell: (row) => row.createdBy.name },
          { key: "date", header: "Date", cell: (row) => <span className="whitespace-nowrap">{formatDay(today(row.createdAt))}</span> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "abstract" : "abstracts"} />
    </>
  );
}
