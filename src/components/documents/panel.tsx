import { FileText } from "lucide-react";
import { DocumentActions } from "@/components/documents/actions";
import { EmptyState, Tag } from "@/components/common";
import { UploadArea, type UploadLinks } from "@/components/upload";
import type { DocumentCategory, Prisma } from "@/generated/prisma/client";
import { formatDay, today } from "@/lib/dates";
import { previewKind } from "@/lib/files";
import { DOCUMENT_CATEGORY } from "@/lib/labels";
import { formatBytes } from "@/lib/text";
import { db } from "@/server/db";

/** Files attached to one record, with an upload area. Used on enquiries, projects and clients. */
export async function DocumentsPanel({ where, links, category, emptyText }: { where: Prisma.DocumentWhereInput; links: UploadLinks; category?: DocumentCategory; emptyText: string }) {
  const documents = await db.document.findMany({ where: { ...where, status: "READY", archivedAt: null }, orderBy: { createdAt: "desc" }, include: { project: { select: { id: true, name: true } }, client: { select: { id: true, name: true } } }, take: 100 });
  return (
    <div className="flex flex-col gap-4">
      <UploadArea links={links} category={category} />
      {documents.length ? (
        <ul className="divide-y">
          {documents.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2.5">
              <FileText className="size-4 shrink-0 text-faint" aria-hidden />
              <div className="min-w-0 flex-1">
                <a href={`/api/documents/${item.id}${previewKind(item.mimeType) ? "" : "?download"}`} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium hover:underline">
                  {item.name}
                </a>
                <p className="text-xs text-faint">
                  {formatBytes(item.sizeBytes)} · {formatDay(today(item.createdAt))}
                </p>
              </div>
              <Tag className="hidden sm:inline-flex">{DOCUMENT_CATEGORY[item.category]}</Tag>
              <DocumentActions document={{ id: item.id, name: item.name, category: item.category, notes: item.notes, archived: false, project: item.project, client: item.client }} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No files yet">{emptyText}</EmptyState>
      )}
    </div>
  );
}
