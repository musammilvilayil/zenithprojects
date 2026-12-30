import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { EmptyState, PageHeader, Panel, Tag, TextLink } from "@/components/common";
import { DataTable, RowActions } from "@/components/data-table";
import { DocumentActions } from "@/components/documents/actions";
import { Filters, Pagination } from "@/components/filters";
import { UploadArea } from "@/components/upload";
import type { Prisma } from "@/generated/prisma/client";
import { formatDay, today } from "@/lib/dates";
import { previewKind } from "@/lib/files";
import { code, DOCUMENT_CATEGORY, options } from "@/lib/labels";
import { formatBytes } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("documents.manage");
  const params = await searchParams;
  const q = params.q?.trim();
  const category = oneOf(params.category, DOCUMENT_CATEGORY);
  const where: Prisma.DocumentWhereInput = {
    status: "READY",
    archivedAt: params.archived === "yes" ? { not: null } : null,
    ...(category ? { category } : {}),
    ...(params.project ? { projectId: params.project } : {}),
    ...(params.client ? { clientId: params.client } : {}),
    ...(q ? { OR: [{ name: contains(q) }, { originalName: contains(q) }, { notes: contains(q) }, { project: { name: contains(q) } }, { client: { name: contains(q) } }] } : {}),
  };
  const [total, project, client] = await Promise.all([
    db.document.count({ where }),
    params.project ? db.project.findUnique({ where: { id: params.project }, select: { id: true, name: true } }) : null,
    params.client ? db.client.findUnique({ where: { id: params.client }, select: { id: true, name: true } }) : null,
  ]);
  const { page, pages, skip, take } = readPage(params, total);
  const documents = await db.document.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { project: { select: { id: true, name: true, number: true } }, client: { select: { id: true, name: true } }, uploadedBy: { select: { name: true } } } });
  const filtered = Object.keys(params).some((key) => key !== "page");
  return (
    <>
      <PageHeader title="Documents" description="Private files. Only the two of you can open them, after signing in." />
      <Panel className="mb-5">
        <UploadArea links={{ projectId: project?.id, clientId: client?.id }} />
        {(project ?? client) && <p className="mt-2 text-center text-xs text-muted-foreground">New files are linked to {[project?.name, client?.name].filter(Boolean).join(" and ")}.</p>}
      </Panel>
      <Filters
        search="Search file, project or client"
        filters={[
          { name: "category", label: "Category", options: options(DOCUMENT_CATEGORY) },
          { name: "project", label: "Project", source: "projects", current: project?.name },
          { name: "client", label: "Client", source: "clients", current: client?.name },
          { name: "archived", label: "Current", options: [{ value: "yes", label: "Archived" }] },
        ]}
      />
      <DataTable
        caption="Documents"
        rows={documents}
        rowKey={(row) => row.id}
        empty={<EmptyState icon={FileText} title={filtered ? "No documents match these filters" : "No documents yet"}>{filtered ? "Try another search." : "Upload files here, or from a project, client or enquiry."}</EmptyState>}
        columns={[
          {
            key: "name",
            header: "File",
            mobile: "title",
            className: "max-w-96",
            cell: (row) => (
              <a href={`/api/documents/${row.id}${previewKind(row.mimeType) ? "" : "?download"}`} target="_blank" rel="noreferrer" className="font-medium break-words hover:underline">
                {row.name}
              </a>
            ),
          },
          { key: "category", header: "Category", cell: (row) => <Tag>{DOCUMENT_CATEGORY[row.category]}</Tag> },
          { key: "project", header: "Project", cell: (row) => (row.project ? <TextLink href={`/projects/${row.project.id}?tab=documents`} title={row.project.name}>{code("project", row.project.number)}</TextLink> : <span className="text-faint">—</span>) },
          { key: "client", header: "Client", cell: (row) => (row.client ? <TextLink href={`/clients/${row.client.id}`}>{row.client.name}</TextLink> : <span className="text-faint">—</span>) },
          { key: "size", header: "Size", align: "right", mobile: "hidden", cell: (row) => formatBytes(row.sizeBytes) },
          { key: "by", header: "Uploaded by", mobile: "hidden", cell: (row) => row.uploadedBy?.name ?? "Client form" },
          { key: "date", header: "Date", cell: (row) => <span className="whitespace-nowrap">{formatDay(today(row.createdAt))}</span> },
          { key: "actions", header: "Actions", align: "right", cell: (row) => <RowActions><DocumentActions document={{ id: row.id, name: row.name, category: row.category, notes: row.notes, archived: !!row.archivedAt, project: row.project, client: row.client }} /></RowActions> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "document" : "documents"} />
    </>
  );
}
