import type { Metadata } from "next";
import { FileText, Upload } from "lucide-react";
import { AbstractTabs } from "@/components/abstracts/tabs";
import { EmptyState, LinkButton, PageHeader, Tag } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { Pagination } from "@/components/filters";
import { formatDay, today } from "@/lib/dates";
import type { Tone } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Uploaded abstracts" };

const STATUS: Record<string, { label: string; tone: Tone }> = { PENDING: { label: "Not read yet", tone: "neutral" }, EXTRACTED: { label: "Ready to review", tone: "warning" }, SAVED: { label: "Saved to library", tone: "success" }, FAILED: { label: "Could not be read", tone: "danger" } };

export default async function UploadsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("abstracts.manage");
  const total = await db.abstractSourceDocument.count();
  const { page, pages, skip, take } = readPage(await searchParams, total);
  const rows = await db.abstractSourceDocument.findMany({ orderBy: { createdAt: "desc" }, skip, take, include: { document: { select: { name: true, uploadedBy: { select: { name: true } } } }, ideas: { select: { title: true }, take: 1 } } });
  return (
    <>
      <PageHeader title="Abstracts" description="The original files. They stay private and are never sent to clients.">
        <LinkButton href="/abstracts/upload">
          <Upload aria-hidden /> Upload abstract
        </LinkButton>
      </PageHeader>
      <AbstractTabs active="uploads" />
      <DataTable
        caption="Uploaded abstracts"
        rows={rows}
        rowKey={(row) => row.id}
        href={(row) => `/abstracts/review/${row.id}`}
        empty={<EmptyState icon={FileText} title="No uploads yet" action={<LinkButton href="/abstracts/upload"><Upload aria-hidden /> Upload abstract</LinkButton>}>PDF, DOCX and TXT files can be read.</EmptyState>}
        columns={[
          { key: "name", header: "File", mobile: "title", cell: (row) => row.document.name },
          { key: "status", header: "Status", cell: (row) => <Tag tone={STATUS[row.status]!.tone}>{STATUS[row.status]!.label}</Tag> },
          { key: "idea", header: "Idea", cell: (row) => row.ideas[0]?.title ?? <span className="text-faint">—</span> },
          { key: "by", header: "Uploaded by", cell: (row) => row.document.uploadedBy?.name ?? "Client form" },
          { key: "date", header: "Date", cell: (row) => formatDay(today(row.createdAt)) },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "file" : "files"} />
    </>
  );
}
