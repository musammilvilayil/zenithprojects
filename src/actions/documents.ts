"use server";

import { archiveSchema, idSchema } from "@/lib/schemas/crm";
import { documentSchema } from "@/lib/schemas/documents";
import { action } from "@/server/action";
import { audit, changes } from "@/server/audit";
import { transaction } from "@/server/db";
import { deleteDocument as remove } from "@/server/documents/service";
import { notFound } from "@/server/errors";

export const updateDocument = action("documents.manage", documentSchema, ({ id, ...data }, user) =>
  transaction(async (tx) => {
    const before = await tx.document.findUnique({ where: { id } });
    if (!before) throw notFound("That document");
    await tx.document.update({ where: { id }, data });
    await audit(tx, { userId: user.id, action: "document.updated", entity: "Document", entityId: id, projectId: data.projectId, summary: `Updated document ${data.name}`, ...(changes(before, data) ?? {}) });
    return null;
  }),
);
export const archiveDocument = action("documents.manage", archiveSchema, ({ id, archived }, user) =>
  transaction(async (tx) => {
    const row = await tx.document.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId: user.id, action: archived ? "document.archived" : "document.restored", entity: "Document", entityId: id, projectId: row.projectId, summary: `${archived ? "Archived" : "Restored"} document ${row.name}` });
    return null;
  }),
);
export const deleteDocument = action("documents.manage", idSchema, async ({ id }, user) => {
  await remove(id, user.id);
  return null;
});
