import { authorize } from "@/server/auth/session";
import { respond } from "@/server/route";
import { listTemplates } from "@/server/whatsapp/client";

export const dynamic = "force-dynamic";

/** Approved message templates, read from Meta when the reply box needs them. */
export async function GET() {
  return respond(async () => {
    await authorize("whatsapp.manage");
    return Response.json(await listTemplates(), { headers: { "Cache-Control": "private, max-age=60" } });
  });
}
