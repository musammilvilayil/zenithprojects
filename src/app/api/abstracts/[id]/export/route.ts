import { FILE_TYPES } from "@/lib/files";
import type { GeneratedContent } from "@/lib/abstracts/sections";
import { abstractDocx, abstractPdf } from "@/server/abstracts/export";
import { remainingDetails } from "@/server/abstracts/service";
import { authorize } from "@/server/auth/session";
import { db } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { attachment, respond } from "@/server/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    await authorize("abstracts.manage");
    const query = new URL(request.url).searchParams;
    const format = query.get("format") === "docx" ? "docx" : "pdf";
    const item = await db.generatedAbstract.findUnique({ where: { id: (await params).id }, include: { template: true, idea: { select: { source: { select: { excludedDetails: true } } } } } });
    if (!item) throw notFound("That abstract");
    const content = item.content as unknown as GeneratedContent;
    const found = remainingDetails(item.title, content, item.idea.source?.excludedDetails);
    if (found.length && query.get("allow") !== "1") {
      throw new AppError(`College or personal details are still in this abstract: ${found.map((detail) => detail.value).join("; ")}. Remove them, or export anyway from the editor.`, "CONFIRM");
    }
    const bytes = await (format === "docx" ? abstractDocx : abstractPdf)({ title: item.title, content, template: item.template });
    const name = `${item.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 80) || "Abstract"}.${format}`;
    return new Response(bytes as BodyInit, {
      headers: { "Content-Type": FILE_TYPES[format], "Content-Disposition": attachment(name, format === "pdf" && query.has("inline")), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  });
}
