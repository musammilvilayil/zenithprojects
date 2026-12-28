import { authorize } from "@/server/auth/session";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { attachment, respond } from "@/server/route";
import { downloadMedia } from "@/server/whatsapp/client";

export const dynamic = "force-dynamic";

const INLINE = /^(image\/(jpeg|png|webp|gif)|audio\/|video\/mp4|application\/pdf)/;

/** Streams a message's file from Meta. The browser never sees Meta's address or the token. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    await authorize("whatsapp.manage");
    const message = await db.whatsAppMessage.findUnique({ where: { id: (await params).id }, select: { mediaId: true, mediaFilename: true, type: true } });
    if (!message?.mediaId) throw notFound("That file");
    const file = await downloadMedia(message.mediaId);
    const type = file.mimeType.split(";")[0]!.trim();
    return new Response(file.body, {
      headers: {
        "Content-Type": INLINE.test(type) ? type : "application/octet-stream",
        "Content-Disposition": attachment(message.mediaFilename ?? `whatsapp-${message.type}`, INLINE.test(type)),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        ...(file.size ? { "Content-Length": file.size } : {}),
      },
    });
  });
}
