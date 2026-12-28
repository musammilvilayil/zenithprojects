import { after, type NextRequest } from "next/server";
import { safeEqual } from "@/server/crypto";
import { logError } from "@/server/errors";
import { getIntegration } from "@/server/integrations/store";
import { classifyConversation, processEvent, storeEvent, verifySignature } from "@/server/whatsapp/webhook";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 4 * 1024 * 1024;

/** Meta calls this once when the webhook address is saved in its dashboard. */
export async function GET(request: NextRequest) {
  const { verifyToken } = await getIntegration("whatsapp");
  if (!verifyToken) return Response.json({ error: "The WhatsApp webhook verify token is not set. Add it on the Integrations page." }, { status: 503 });
  const query = request.nextUrl.searchParams;
  const challenge = query.get("hub.challenge");
  if (query.get("hub.mode") !== "subscribe" || !challenge || !safeEqual(query.get("hub.verify_token") ?? "", verifyToken)) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(challenge, { headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: NextRequest) {
  try {
    const { appSecret } = await getIntegration("whatsapp");
    if (!appSecret) return Response.json({ error: "The Meta app secret is not set, so webhooks cannot be verified. Add it on the Integrations page." }, { status: 503 });
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return new Response("Too large", { status: 413 });
    const raw = new Uint8Array(await request.arrayBuffer());
    if (raw.byteLength > MAX_BODY) return new Response("Too large", { status: 413 });
    if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), appSecret)) return new Response("Invalid signature", { status: 401 });
    let payload: unknown;
    try {
      payload = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }
    const event = await storeEvent(raw, payload);
    if (!event.done) {
      const conversations = await processEvent(event.id);
      // AI suggestions are slow, so they run after Meta has its answer.
      after(async () => {
        for (const id of conversations) await classifyConversation(id).catch((error) => logError("whatsapp.classify", error));
      });
    }
    return Response.json({ received: true });
  } catch (error) {
    // Not stored: the error status makes Meta deliver it again.
    logError("whatsapp.webhook", error);
    return new Response("Temporary failure", { status: 500 });
  }
}
