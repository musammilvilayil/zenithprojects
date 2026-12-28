import { safeEqual } from "@/server/crypto";
import { env } from "@/server/env";
import { runDaily } from "@/server/notifications/daily";
import { respond } from "@/server/route";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  return respond(async () => {
    if (!env.cronSecret) return Response.json({ error: "CRON_SECRET is not set." }, { status: 503 });
    if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${env.cronSecret}`)) return Response.json({ error: "Not allowed" }, { status: 401 });
    return Response.json(await runDaily());
  });
}
