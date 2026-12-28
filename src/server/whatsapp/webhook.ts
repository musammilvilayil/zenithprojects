import "server-only";
import type { MessageStatus, Prisma } from "@/generated/prisma/client";
import { today } from "@/lib/dates";
import { phoneDigits, phoneKey, truncate } from "@/lib/text";
import { isAiConfigured } from "../ai/provider";
import { hmacSha256, safeEqual, sha256 } from "../crypto";
import { db, transaction, type Tx } from "../db";
import { logError } from "../errors";
import { getIntegration, recordFailure } from "../integrations/store";
import { notifyPartners } from "../notifications/notify";
import { classifyWithAi, classifyWithRules, type Suggestion } from "./classify";
import { changeSchema, messageMedia, messageSchema, messageText, messageTime, payloadSchema, statusSchema, type IncomingMessage } from "./payload";
import { detectReferral } from "./referral";

export function verifySignature(raw: Uint8Array, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  return safeEqual(header.slice(7), hmacSha256(appSecret, raw));
}

/** Saves the delivery first, so nothing is lost if processing fails. The same body is only stored once. */
export async function storeEvent(raw: Uint8Array, payload: unknown): Promise<{ id: string; done: boolean }> {
  const eventKey = `whatsapp:${sha256(raw)}`;
  const event = await db.webhookEvent.upsert({
    where: { eventKey },
    create: { provider: "whatsapp", eventKey, payload: payload as Prisma.InputJsonValue },
    update: {},
    select: { id: true, status: true },
  });
  return { id: event.id, done: event.status === "PROCESSED" };
}

/** Safe to run any number of times: messages are keyed by Meta's message ID. Returns conversations that need classifying. */
export async function processEvent(id: string): Promise<string[]> {
  const event = await db.webhookEvent.update({ where: { id }, data: { attempts: { increment: 1 } } });
  const touched = new Set<string>();
  const problems: string[] = [];
  try {
    const { phoneNumberId } = await getIntegration("whatsapp");
    const payload = payloadSchema.parse(event.payload);
    if (payload.object === "whatsapp_business_account") {
      for (const raw of payload.entry.flatMap((entry) => entry.changes)) {
        const change = changeSchema.parse(raw);
        const target = change.value.metadata?.phone_number_id;
        if (phoneNumberId && target && target !== phoneNumberId) {
          problems.push(`Ignored an update for another phone number (${target})`);
          continue;
        }
        await handleChange(change, touched);
      }
    } else {
      problems.push(`Ignored an update for ${payload.object}`);
    }
    await db.webhookEvent.update({ where: { id }, data: { status: "PROCESSED", processedAt: new Date(), error: problems.join("; ") || null } });
  } catch (error) {
    logError("whatsapp.webhook", error);
    await db.webhookEvent.update({ where: { id }, data: { status: "FAILED", error: (error instanceof Error ? error.message : String(error)).slice(0, 1000) } });
  }
  return [...touched];
}

/** Retries deliveries that failed, for example while the database was unavailable. */
export async function retryFailedEvents(limit = 50): Promise<{ retried: number; stillFailing: number }> {
  const stale = new Date(Date.now() - 5 * 60_000);
  const events = await db.webhookEvent.findMany({
    where: { provider: "whatsapp", attempts: { lt: 10 }, OR: [{ status: "FAILED" }, { status: "RECEIVED", receivedAt: { lt: stale } }] },
    orderBy: { receivedAt: "asc" },
    take: limit,
    select: { id: true },
  });
  for (const event of events) {
    for (const conversationId of await processEvent(event.id)) await classifyConversation(conversationId);
  }
  const stillFailing = events.length ? await db.webhookEvent.count({ where: { id: { in: events.map((event) => event.id) }, status: "FAILED" } }) : 0;
  return { retried: events.length, stillFailing };
}

type Change = ReturnType<typeof changeSchema.parse>;

async function handleChange(change: Change, touched: Set<string>): Promise<void> {
  const { value } = change;
  if (change.field === "messages") {
    for (const raw of value.messages ?? []) {
      const message = messageSchema.parse(raw);
      const contact = value.contacts?.find((item) => (message.from && item.wa_id === message.from) || (message.from_user_id && item.user_id === message.from_user_id)) ?? value.contacts?.[0];
      const saved = await saveMessage(message, {
        waId: message.from ?? contact?.wa_id ?? null,
        userId: message.from_user_id ?? contact?.user_id ?? null,
        profileName: contact?.profile?.name ?? null,
        username: contact?.profile?.username ?? null,
      }, "live");
      if (saved) touched.add(saved);
    }
    for (const raw of value.statuses ?? []) await saveStatus(statusSchema.parse(raw));
  } else if (change.field === "smb_message_echoes") {
    // Sent by a partner from the WhatsApp Business App on their phone.
    for (const raw of value.message_echoes ?? []) {
      const message = messageSchema.parse(raw);
      await saveMessage(message, { waId: message.to ?? null, userId: message.to_user_id ?? null, profileName: null, username: null }, "echo");
    }
  } else if (change.field === "smb_app_state_sync") {
    for (const item of value.state_sync ?? []) {
      const waId = item.contact?.phone_number ? phoneDigits(item.contact.phone_number) : null;
      if (item.type && item.type !== "contact") continue;
      await withContactRetry(async (tx) => {
        const contact = await upsertContact(tx, { waId, userId: item.contact?.user_id ?? null, profileName: null, username: item.contact?.username ?? null });
        if (contact) await tx.whatsAppContact.update({ where: { id: contact.id }, data: { name: item.action === "remove" ? null : (item.contact?.full_name ?? item.contact?.first_name ?? null) } });
      });
    }
  } else if (change.field === "history") {
    const own = phoneDigits(value.metadata?.display_phone_number);
    for (const part of value.history ?? []) {
      const declined = part.errors?.[0];
      if (declined) await recordFailure("whatsapp", `Message history was not shared: ${declined.message ?? declined.code ?? "declined"}`);
      for (const thread of part.threads ?? []) {
        const person = { waId: thread.context?.wa_id ?? thread.id ?? null, userId: thread.context?.user_id ?? null, profileName: null, username: thread.context?.username ?? null };
        for (const raw of thread.messages ?? []) {
          const message = messageSchema.parse(raw);
          const saved = await saveMessage(message, person, own && message.from === own ? "history-out" : "history-in");
          if (saved) touched.add(saved);
        }
      }
    }
  } else if (change.field === "account_update" && value.event) {
    if (/REMOVED|OFFBOARDED|RESTRICT|DISABLED|BAN|VIOLATION/i.test(value.event)) await recordFailure("whatsapp", `Meta reported an account change: ${value.event.toLowerCase().replaceAll("_", " ")}`);
  }
}

// ---------------------------------------------------------------- Contacts

interface Person {
  waId: string | null;
  userId: string | null;
  profileName: string | null;
  username: string | null;
}

/** Two deliveries can create the same contact at the same moment. The loser simply runs again. */
async function withContactRetry<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await transaction(work);
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002" || attempt >= 4) throw error;
    }
  }
}

export async function upsertContact(tx: Tx, person: Person) {
  if (!person.waId && !person.userId) return null;
  const byNumber = person.waId ? await tx.whatsAppContact.findUnique({ where: { waId: person.waId } }) : null;
  const byUser = person.userId ? await tx.whatsAppContact.findUnique({ where: { userId: person.userId } }) : null;
  const existing = byNumber ?? byUser;
  const key = phoneKey(person.waId);
  const details = {
    ...(person.profileName ? { profileName: person.profileName } : {}),
    ...(person.username ? { username: person.username } : {}),
  };
  if (existing) {
    return tx.whatsAppContact.update({
      where: { id: existing.id },
      data: {
        ...details,
        ...(person.userId && !existing.userId && !byUser ? { userId: person.userId } : {}),
        ...(person.waId && !existing.waId ? { waId: person.waId, phone: `+${person.waId}`, phoneKey: key } : {}),
      },
    });
  }
  const client = key ? await tx.client.findFirst({ where: { OR: [{ phoneKey: key }, { whatsappKey: key }], archivedAt: null }, select: { id: true } }) : null;
  const referral = key ? await tx.referral.findFirst({ where: { phoneKey: key }, select: { id: true } }) : null;
  return tx.whatsAppContact.create({
    data: { waId: person.waId, userId: person.userId, phone: person.waId ? `+${person.waId}` : null, phoneKey: key, ...details, clientId: client?.id ?? null, referralId: referral?.id ?? null },
  });
}

// ---------------------------------------------------------------- Messages

type Source = "live" | "echo" | "history-in" | "history-out";

const HISTORY_STATUS: Record<string, MessageStatus> = { READ: "READ", PLAYED: "READ", DELIVERED: "DELIVERED", SENT: "SENT", PENDING: "PENDING", ERROR: "FAILED" };

/** Returns the conversation ID when a new customer message was stored, or null for a repeat or an outgoing message. */
async function saveMessage(message: IncomingMessage, person: Person, source: Source): Promise<string | null> {
  return withContactRetry(async (tx) => {
    if (await tx.whatsAppMessage.findUnique({ where: { waMessageId: message.id }, select: { id: true } })) return null;
    const contact = await upsertContact(tx, person);
    if (!contact) return null;
    const inbound = source === "live" || source === "history-in";
    const sentAt = messageTime(message);
    const body = messageText(message);
    let conversation = await tx.whatsAppConversation.findUnique({ where: { contactId: contact.id } });
    const isNew = !conversation;
    conversation ??= await tx.whatsAppConversation.create({ data: { contactId: contact.id } });
    await tx.whatsAppMessage.create({
      data: {
        conversationId: conversation.id,
        waMessageId: message.id,
        direction: inbound ? "INBOUND" : "OUTBOUND",
        origin: inbound ? "CUSTOMER" : "BUSINESS_APP",
        type: message.type,
        body,
        ...messageMedia(message),
        ...(message.referral ? { adReferral: message.referral } : {}),
        status: inbound ? "RECEIVED" : source === "echo" ? "SENT" : (HISTORY_STATUS[message.history_context?.status?.toUpperCase() ?? ""] ?? "SENT"),
        sentAt,
      },
    });
    const later = (current: Date | null) => (!current || sentAt > current ? sentAt : current);
    const data: Prisma.WhatsAppConversationUncheckedUpdateInput = { lastMessageAt: later(conversation.lastMessageAt) };
    let category = conversation.category;
    if (inbound) {
      data.lastInboundAt = later(conversation.lastInboundAt);
      if (source === "live") {
        data.unread = { increment: 1 };
        // A rejected contact who writes again is looked at again, unless it was spam.
        if (conversation.reviewStatus === "REJECTED" && conversation.category !== "SPAM") data.reviewStatus = "PENDING";
      }
      const suggestion = classifyWithRules(body ?? "", !!contact.clientId);
      if (!conversation.classifiedBy || conversation.classifiedBy === "Rules") {
        // A short "ok" must not wipe what an earlier message already told us.
        const earlier = conversation.suggestion as Suggestion | null;
        const merged = mergeSuggestion(earlier, suggestion);
        category = merged.category;
        Object.assign(data, { category, suggestion: merged, classifiedBy: "Rules", classifiedAt: new Date() });
      }
      if (conversation.referralSource === "UNKNOWN") {
        const found = await detectReferral(tx, { phoneKey: contact.phoneKey, isClient: !!contact.clientId, ad: message.referral, mentionedName: suggestion.referral });
        if (found.source !== "UNKNOWN" || found.evidence) Object.assign(data, { referralSource: found.source, referralId: found.referralId, referralEvidence: found.evidence });
      }
    }
    await tx.whatsAppConversation.update({ where: { id: conversation.id }, data });
    if (source === "live" && category !== "SPAM" && (isNew || category === "PROJECT_ENQUIRY") && ["PENDING", "REJECTED"].includes(conversation.reviewStatus)) {
      await notifyPartners(tx, {
        type: "WHATSAPP_ENQUIRY",
        title: `WhatsApp message to review: ${contact.name ?? contact.profileName ?? contact.phone ?? "unknown number"}`,
        body: body ? truncate(body, 140) : null,
        href: `/enquiries/whatsapp?c=${conversation.id}`,
        dedupeKey: `wa:${conversation.id}:${today()}`,
      });
    }
    return inbound ? conversation.id : null;
  });
}

const WEAK = new Set(["UNKNOWN", "GENERAL_CONVERSATION", "EXISTING_CLIENT"]);

export function mergeSuggestion(earlier: Suggestion | null, next: Suggestion): Suggestion {
  if (!earlier) return next;
  const keepEarlier = WEAK.has(next.category) && !WEAK.has(earlier.category);
  const result: Suggestion = keepEarlier ? { ...earlier } : { ...next };
  const other = keepEarlier ? next : earlier;
  for (const key of ["clientName", "phone", "college", "course", "projectType", "requirements", "budget", "referral"] as const) result[key] ??= other[key];
  return result;
}

const ORDER: MessageStatus[] = ["PENDING", "SENT", "DELIVERED", "READ"];

/** Status updates can arrive out of order, so a message never moves backwards. */
async function saveStatus(update: ReturnType<typeof statusSchema.parse>): Promise<void> {
  const next = ({ sent: "SENT", delivered: "DELIVERED", read: "READ", played: "READ", failed: "FAILED" } as Record<string, MessageStatus>)[update.status];
  if (!next) return;
  const message = await db.whatsAppMessage.findUnique({ where: { waMessageId: update.id }, select: { id: true, status: true } });
  if (!message) return;
  if (next === "FAILED") {
    const problem = update.errors?.[0];
    await db.whatsAppMessage.update({ where: { id: message.id }, data: { status: "FAILED", error: problem?.error_data?.details ?? problem?.message ?? problem?.title ?? "WhatsApp could not deliver this message" } });
  } else if (ORDER.indexOf(next) > ORDER.indexOf(message.status)) {
    await db.whatsAppMessage.update({ where: { id: message.id }, data: { status: next } });
  }
}

// ---------------------------------------------------------------- Classification

/** Asks the AI provider for a better suggestion than the keyword rules. It never creates a lead and never overrides a person. */
export async function classifyConversation(conversationId: string, options: { force?: boolean } = {}): Promise<"ai" | "rules" | "skipped"> {
  const conversation = await db.whatsAppConversation.findUnique({
    where: { id: conversationId },
    include: { contact: true, messages: { orderBy: { sentAt: "desc" }, take: 25, select: { direction: true, body: true } } },
  });
  if (!conversation) return "skipped";
  if (!options.force && (conversation.reviewStatus !== "PENDING" || conversation.classifiedBy === "Manual")) return "skipped";
  const messages = conversation.messages.filter((item): item is { direction: typeof item.direction; body: string } => !!item.body).reverse();
  if (!messages.length) return "skipped";
  if (!(await isAiConfigured())) {
    if (!options.force) return "rules";
    const suggestion = messages.filter((item) => item.direction === "INBOUND").map((item) => classifyWithRules(item.body, !!conversation.contact.clientId)).reduce<Suggestion | null>((all, item) => mergeSuggestion(all, item), null);
    if (suggestion) await db.whatsAppConversation.update({ where: { id: conversationId }, data: { category: suggestion.category, suggestion, classifiedBy: "Rules", classifiedAt: new Date() } });
    return "rules";
  }
  try {
    const { suggestion, model } = await classifyWithAi(messages, conversation.contact.name ?? conversation.contact.profileName);
    const referral =
      conversation.referralSource === "UNKNOWN" && suggestion.referral
        ? await detectReferral(db, { phoneKey: conversation.contact.phoneKey, isClient: !!conversation.contact.clientId, ad: null, mentionedName: suggestion.referral })
        : null;
    await db.whatsAppConversation.update({
      where: { id: conversationId },
      data: {
        category: suggestion.category,
        suggestion,
        classifiedBy: model,
        classifiedAt: new Date(),
        ...(referral ? { referralSource: referral.source, referralId: referral.referralId, referralEvidence: referral.evidence } : {}),
      },
    });
    return "ai";
  } catch (error) {
    // The keyword suggestion stays in place. The provider's error is on the Integrations page.
    if (options.force) throw error;
    logError("whatsapp.classify", error);
    return "rules";
  }
}
