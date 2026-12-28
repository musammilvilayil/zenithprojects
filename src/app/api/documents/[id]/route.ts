import { previewKind } from "@/lib/files";
import { authorize } from "@/server/auth/session";
import { db } from "@/server/db";
import { storageFor } from "@/server/documents/storage";
import { notFound } from "@/server/errors";
import { attachment, respond } from "@/server/route";

export const dynamic = "force-dynamic";

/** The only way to a stored file. Needs a signed-in partner; there are no public links. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    await authorize("documents.manage");
    const document = await db.document.findUnique({ where: { id: (await params).id } });
    if (!document || document.status !== "READY") throw notFound("That document");
    const inline = !new URL(request.url).searchParams.has("download") && previewKind(document.mimeType) !== null;
    return new Response(await storageFor(document.storageDriver).stream(document.storageKey), {
      headers: {
        "Content-Type": inline && document.mimeType.startsWith("text/") ? "text/plain; charset=utf-8" : document.mimeType,
        "Content-Length": String(document.sizeBytes),
        "Content-Disposition": attachment(document.originalName, inline),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
