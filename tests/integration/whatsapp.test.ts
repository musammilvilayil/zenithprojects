import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { createLead, deleteLead, saveReferral } from "@/actions/crm";
import { classifyAgain, linkLead, sendReply, setReview, startManualConversation } from "@/actions/whatsapp";
import { testIntegration } from "@/actions/integrations";
import { GET, POST } from "@/app/api/webhooks/whatsapp/route";
import { hmacSha256 } from "@/server/crypto";
import { db } from "@/server/db";
import { describeIntegration } from "@/server/integrations/store";
import { retryFailedEvents } from "@/server/whatsapp/webhook";
import { settle } from "../support/request";
import { createWorld, fails, leadInput, ok, referralInput, signIn } from "../support/world";

const SECRET = "test-app-secret";
const address = "http://localhost:3101/api/webhooks/whatsapp";

beforeAll(async () => {
  await createWorld();
  await signIn();
});

const configure = () => Object.assign(process.env, { WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: "verify-me" });

function delivery(field: string, value: object) {
  return { object: "whatsapp_business_account", entry: [{ id: "1000", changes: [{ field, value: { messaging_product: "whatsapp", metadata: { display_phone_number: "919497600000", phone_number_id: "2000" }, ...value } }] }] };
}
function incoming(id: string, from: string, body: string, name = "Test Sender", extra: object = {}) {
  return delivery("messages", { contacts: [{ profile: { name }, wa_id: from }], messages: [{ id, from, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body }, ...extra }] });
}
async function post(payload: unknown, secret = SECRET, raw = JSON.stringify(payload)) {
  const response = await POST(new NextRequest(address, { method: "POST", body: raw, headers: { "x-hub-signature-256": `sha256=${hmacSha256(secret, raw)}` } }));
  await settle();
  return response;
}
const conversationOf = (waId: string) => db.whatsAppConversation.findFirstOrThrow({ where: { contact: { waId } }, include: { messages: true, contact: true } });

describe("Before Meta is configured", () => {
  it("says what is missing instead of pretending to work", async () => {
    expect((await GET(new NextRequest(`${address}?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1`))).status).toBe(503);
    expect((await post(incoming("wamid.none", "919400000300", "Hello"))).status).toBe(503);
    expect(await db.whatsAppMessage.count()).toBe(0);
    const status = await describeIntegration("whatsapp");
    expect(status.state).toBe("not_configured");
    expect(status.missing).toEqual(expect.arrayContaining(["Access token", "Phone number ID", "Meta app secret"]));
    const test = fails(await testIntegration({ key: "whatsapp" }));
    expect(test.code).toBe("NOT_CONFIGURED");
    expect(test.error).toContain("Access token");
  });

  it("still lets a partner record a WhatsApp enquiry by hand", async () => {
    const { id } = ok(await startManualConversation({ name: "Typed in", phone: "9400000301", body: "Need a final year project on IoT" }));
    const conversation = await db.whatsAppConversation.findUniqueOrThrow({ where: { id }, include: { messages: true } });
    expect(conversation).toMatchObject({ reviewStatus: "PENDING", category: "PROJECT_ENQUIRY", lastInboundAt: null });
    expect(conversation.messages[0]).toMatchObject({ origin: "MANUAL", waMessageId: null });
    expect(fails(await sendReply({ conversationId: id, body: "Hi" })).code).toBe("CONFLICT");
  });
});

describe("Workflow G: webhook to reviewed lead", () => {
  beforeAll(configure);

  it("answers Meta's verification only for the right token", async () => {
    const good = await GET(new NextRequest(`${address}?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345`));
    expect([good.status, await good.text()]).toEqual([200, "12345"]);
    expect((await GET(new NextRequest(`${address}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345`))).status).toBe(403);
  });

  it("refuses a delivery that Meta did not sign", async () => {
    expect((await post(incoming("wamid.bad", "919400000310", "Hi"), "another-secret")).status).toBe(401);
    expect((await POST(new NextRequest(address, { method: "POST", body: "{}" }))).status).toBe(401);
    expect(await db.webhookEvent.count()).toBe(0);
  });

  it("stores an enquiry once, however often it is delivered, and never makes a lead by itself", async () => {
    const payload = incoming("wamid.1", "919400000311", "Hi, I need a BTech final year project on crop disease detection. Budget 20000", "Arjun");
    const answers = await Promise.all([post(payload), post(payload)]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    expect((await post(payload)).status).toBe(200);
    // The same message inside a different delivery is also a repeat.
    expect((await post({ ...payload, entry: [...payload.entry, ...incoming("wamid.2", "919400000311", "Can we talk today?", "Arjun").entry] })).status).toBe(200);
    const conversation = await conversationOf("919400000311");
    expect(conversation.messages.map((message) => message.waMessageId).sort()).toEqual(["wamid.1", "wamid.2"]);
    expect(conversation).toMatchObject({ reviewStatus: "PENDING", category: "PROJECT_ENQUIRY", classifiedBy: "Rules", referralSource: "UNKNOWN", unread: 2 });
    expect(conversation.suggestion).toMatchObject({ course: "BTECH", budget: "20000", referral: null });
    expect(conversation.contact).toMatchObject({ profileName: "Arjun", phone: "+919400000311" });
    expect(await db.lead.count()).toBe(0);
    expect(await db.notification.count({ where: { type: "WHATSAPP_ENQUIRY", dedupeKey: { startsWith: `wa:${conversation.id}` } } })).toBe(2);
  });

  it("creates the lead only when a person approves, once", async () => {
    const conversation = await conversationOf("919400000311");
    const input = { ...leadInput({ clientName: "Arjun", phone: "919400000311", referralSource: "WHATSAPP" }), conversationId: conversation.id };
    const lead = ok(await createLead(input));
    expect(await conversationOf("919400000311")).toMatchObject({ reviewStatus: "LEAD_CREATED", leadId: lead.id });
    expect(fails(await createLead({ ...input, confirmed: true })).code).toBe("CONFLICT");
    expect(await db.lead.count()).toBe(1);
  });

  it("a rejected conversation makes no lead and comes back if they write again", async () => {
    await post(incoming("wamid.10", "919400000312", "Is this the bakery?"));
    const { id } = await conversationOf("919400000312");
    ok(await setReview({ conversationId: id, status: "REJECTED", clientId: "" }));
    expect(await db.lead.count({ where: { phoneKey: { contains: "9400000312" } } })).toBe(0);
    await post(incoming("wamid.11", "919400000312", "Actually I need a website project"));
    expect((await conversationOf("919400000312")).reviewStatus).toBe("PENDING");
  });

  it("links to a lead that is already there", async () => {
    await post(incoming("wamid.20", "919400000313", "Sharing my requirements"));
    const lead = await db.lead.findFirstOrThrow();
    const { id } = await conversationOf("919400000313");
    ok(await linkLead({ conversationId: id, leadId: lead.id }));
    expect((await conversationOf("919400000313")).reviewStatus).toBe("LINKED");
  });

  it("puts a chat back in the inbox when its lead is deleted", async () => {
    await post(incoming("wamid.25", "919400000325", "I need a project"));
    const { id } = await conversationOf("919400000325");
    const input = { ...leadInput({ clientName: "Deleted Later", phone: "919400000325", referralSource: "WHATSAPP" }), conversationId: id };
    ok(await deleteLead({ id: ok(await createLead(input)).id }));
    expect(await conversationOf("919400000325")).toMatchObject({ reviewStatus: "PENDING", leadId: null });
    // It can become a lead again.
    ok(await deleteLead({ id: ok(await createLead(input)).id }));
  });

  it("names a referral person only on evidence, and otherwise says Unknown", async () => {
    const person = ok(await saveReferral(referralInput({ name: "Ravi Menon", phone: "9400000399" })));
    await post(incoming("wamid.30", "919400000314", "I was referred by Ravi Menon for a project"));
    expect(await conversationOf("919400000314")).toMatchObject({ referralSource: "REFERRAL_PERSON", referralId: person.id });
    await post(incoming("wamid.31", "919400000315", "I was referred by Suresh Kumar for a project"));
    const unknown = await conversationOf("919400000315");
    expect(unknown).toMatchObject({ referralSource: "UNKNOWN", referralId: null });
    expect(unknown.referralEvidence).toContain("Suresh Kumar");
    await post(incoming("wamid.32", "919400000316", "Need a project", "Ad person", { referral: { source_type: "ad", headline: "Final year projects" } }));
    expect((await conversationOf("919400000316")).referralSource).toBe("CAMPAIGN");
  });

  it("tells messages sent from the Business App apart from its own", async () => {
    await post(delivery("smb_message_echoes", { message_echoes: [{ id: "wamid.40", from: "919497600000", to: "919400000313", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Sent from the phone" } }] }));
    const echo = await db.whatsAppMessage.findUniqueOrThrow({ where: { waMessageId: "wamid.40" } });
    expect(echo).toMatchObject({ direction: "OUTBOUND", origin: "BUSINESS_APP" });
    await post(delivery("messages", { statuses: [{ id: "wamid.40", status: "read" }] }));
    await post(delivery("messages", { statuses: [{ id: "wamid.40", status: "delivered" }] }));
    expect((await db.whatsAppMessage.findUniqueOrThrow({ where: { waMessageId: "wamid.40" } })).status).toBe("READ");
  });

  it("keeps the details of a photo or file", async () => {
    await post(incoming("wamid.50", "919400000317", "", "Photo", { type: "document", text: undefined, document: { id: "media-1", mime_type: "application/pdf", filename: "brief.pdf", caption: "My project brief" } }));
    const [message] = (await conversationOf("919400000317")).messages;
    expect(message).toMatchObject({ type: "document", body: "My project brief", mediaId: "media-1", mediaFilename: "brief.pdf" });
  });

  it("keeps a delivery it could not process and tries it again", async () => {
    const response = await post(delivery("messages", { messages: [{ from: "919400000318", type: "text" }] }));
    expect(response.status).toBe(200);
    const event = await db.webhookEvent.findFirstOrThrow({ where: { status: "FAILED" } });
    expect(event.error).toBeTruthy();
    await db.webhookEvent.update({ where: { id: event.id }, data: { payload: incoming("wamid.60", "919400000318", "Fixed now") } });
    expect(await retryFailedEvents()).toEqual({ retried: 1, stillFailing: 0 });
    expect((await conversationOf("919400000318")).messages).toHaveLength(1);
  });

  it("sorts again on request, and will not send without an access token", async () => {
    const { id } = await conversationOf("919400000312");
    ok(await classifyAgain({ conversationId: id }));
    expect(fails(await sendReply({ conversationId: id, body: "Hello" })).code).toBe("NOT_CONFIGURED");
    expect(await db.whatsAppMessage.count({ where: { conversationId: id, origin: "API", status: "SENT" } })).toBe(0);
  });
});
