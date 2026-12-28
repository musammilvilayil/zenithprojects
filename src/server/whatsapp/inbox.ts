import "server-only";
import type { MessageCategory, ReferralSource, ReviewStatus } from "@/generated/prisma/client";
import { formatPhone, toWaId } from "@/lib/text";
import { code, MESSAGE_CATEGORY, REFERRAL_SOURCE } from "@/lib/labels";
import { audit } from "../audit";
import { db, transaction } from "../db";
import { AppError, notFound } from "../errors";
import { sendTemplate, sendText, SERVICE_WINDOW_MS } from "./client";
import { classifyWithRules, type Suggestion } from "./classify";
import { detectReferral } from "./referral";
import { mergeSuggestion, upsertContact } from "./webhook";

export function windowEndsAt(lastInboundAt: Date | null): Date | null {
  return lastInboundAt ? new Date(lastInboundAt.getTime() + SERVICE_WINDOW_MS) : null;
}

async function load(conversationId: string) {
  const conversation = await db.whatsAppConversation.findUnique({ where: { id: conversationId }, include: { contact: true } });
  if (!conversation) throw notFound("That conversation");
  return conversation;
}

/** Stores the message first, then sends it, so an unclear network failure never hides what was attempted. */
async function deliver(conversationId: string, userId: string, type: string, body: string, send: (recipient: { waId: string | null; userId: string | null }) => Promise<string>) {
  const conversation = await load(conversationId);
  const now = new Date();
  const message = await db.whatsAppMessage.create({ data: { conversationId, direction: "OUTBOUND", origin: "API", type, body, status: "PENDING", sentById: userId, sentAt: now } });
  try {
    const waMessageId = await send({ waId: conversation.contact.waId, userId: conversation.contact.userId });
    await db.whatsAppMessage.update({ where: { id: message.id }, data: { waMessageId, status: "SENT" } });
    await db.whatsAppConversation.update({ where: { id: conversationId }, data: { lastMessageAt: now, unread: 0 } });
  } catch (error) {
    const problem = error instanceof Error ? error.message : "Sending failed";
    await db.whatsAppMessage.update({ where: { id: message.id }, data: { status: "FAILED", error: problem } });
    throw error;
  }
}

export async function sendReply(input: { conversationId: string; body: string }, userId: string): Promise<void> {
  const conversation = await load(input.conversationId);
  const ends = windowEndsAt(conversation.lastInboundAt);
  if (!ends || ends <= new Date()) throw new AppError("More than 24 hours have passed since their last message, so WhatsApp only allows an approved template.", "CONFLICT");
  await deliver(input.conversationId, userId, "text", input.body, (recipient) => sendText(recipient, input.body));
}

export async function sendTemplateReply(input: { conversationId: string; name: string; language: string; preview: string; values: string[] }, userId: string): Promise<void> {
  await deliver(input.conversationId, userId, "template", input.preview || `Template: ${input.name}`, (recipient) => sendTemplate(recipient, input));
}

/** Records something said on WhatsApp when the Cloud API is not connected. */
export async function addManualMessage(input: { conversationId: string; direction: "INBOUND" | "OUTBOUND"; body: string }, userId: string): Promise<void> {
  const conversation = await load(input.conversationId);
  const now = new Date();
  await db.whatsAppMessage.create({
    data: { conversationId: input.conversationId, direction: input.direction, origin: "MANUAL", type: "text", body: input.body, status: input.direction === "INBOUND" ? "RECEIVED" : "SENT", sentById: userId, sentAt: now },
  });
  const suggestion = input.direction === "INBOUND" && (!conversation.classifiedBy || conversation.classifiedBy === "Rules") ? mergeSuggestion(conversation.suggestion as Suggestion | null, classifyWithRules(input.body, !!conversation.contact.clientId)) : null;
  await db.whatsAppConversation.update({
    where: { id: conversation.id },
    // lastInboundAt stays as it is: only a real Cloud API message opens the reply window.
    data: { lastMessageAt: now, ...(suggestion ? { category: suggestion.category, suggestion, classifiedBy: "Rules", classifiedAt: now } : {}) },
  });
}

export async function startManualConversation(input: { name: string | null; phone: string | null; body: string }, userId: string): Promise<string> {
  return transaction(async (tx) => {
    const contact = await upsertContact(tx, { waId: toWaId(input.phone!), userId: null, profileName: null, username: null });
    if (!contact) throw new AppError("Enter their WhatsApp number.", "INVALID", { phone: "Enter their WhatsApp number" });
    if (input.name) await tx.whatsAppContact.update({ where: { id: contact.id }, data: { name: input.name } });
    const now = new Date();
    const existing = await tx.whatsAppConversation.findUnique({ where: { contactId: contact.id } });
    const suggestion = mergeSuggestion(existing?.suggestion as Suggestion | null, classifyWithRules(input.body, !!contact.clientId));
    const referral = await detectReferral(tx, { phoneKey: contact.phoneKey, isClient: !!contact.clientId, ad: null, mentionedName: suggestion.referral });
    const conversation =
      existing ??
      (await tx.whatsAppConversation.create({
        data: { contactId: contact.id, category: suggestion.category, suggestion, classifiedBy: "Rules", classifiedAt: now, referralSource: referral.source, referralId: referral.referralId, referralEvidence: referral.evidence },
      }));
    await tx.whatsAppMessage.create({ data: { conversationId: conversation.id, direction: "INBOUND", origin: "MANUAL", type: "text", body: input.body, status: "RECEIVED", sentById: userId, sentAt: now } });
    await tx.whatsAppConversation.update({ where: { id: conversation.id }, data: { lastMessageAt: now, ...(existing?.reviewStatus === "REJECTED" ? { reviewStatus: "PENDING" as const } : {}) } });
    await audit(tx, { userId, action: "whatsapp.added", entity: "WhatsAppConversation", entityId: conversation.id, summary: `Added a WhatsApp conversation with ${input.name ?? formatPhone(contact.phone)} by hand` });
    return conversation.id;
  });
}

export async function setReview(input: { conversationId: string; status: Extract<ReviewStatus, "PENDING" | "REJECTED" | "EXISTING_CLIENT">; clientId: string | null }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const conversation = await tx.whatsAppConversation.findUnique({ where: { id: input.conversationId }, include: { contact: true } });
    if (!conversation) throw notFound("That conversation");
    if (conversation.reviewStatus === "LEAD_CREATED" || conversation.reviewStatus === "LINKED") throw new AppError("This conversation is already linked to a lead.", "CONFLICT");
    if (input.status === "EXISTING_CLIENT") {
      const clientId = input.clientId ?? conversation.contact.clientId;
      if (!clientId) throw new AppError("Choose which client this is.", "INVALID", { clientId: "Choose a client" });
      if (!(await tx.client.findUnique({ where: { id: clientId }, select: { id: true } }))) throw notFound("That client");
      await tx.whatsAppContact.update({ where: { id: conversation.contactId }, data: { clientId } });
    }
    await tx.whatsAppConversation.update({ where: { id: conversation.id }, data: { reviewStatus: input.status, unread: 0 } });
    await audit(tx, {
      userId,
      action: "whatsapp.reviewed",
      entity: "WhatsAppConversation",
      entityId: conversation.id,
      summary: `${input.status === "REJECTED" ? "Rejected" : input.status === "EXISTING_CLIENT" ? "Marked as existing client:" : "Reopened"} the WhatsApp conversation with ${conversation.contact.name ?? conversation.contact.profileName ?? formatPhone(conversation.contact.phone)}`,
      before: { status: conversation.reviewStatus },
      after: { status: input.status },
    });
  });
}

export async function linkLead(input: { conversationId: string; leadId: string }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const conversation = await tx.whatsAppConversation.findUnique({ where: { id: input.conversationId } });
    const lead = await tx.lead.findUnique({ where: { id: input.leadId }, select: { id: true, number: true, clientId: true, mergedIntoId: true } });
    if (!conversation) throw notFound("That conversation");
    if (!lead) throw notFound("That lead");
    if (lead.mergedIntoId) throw new AppError("That lead was merged into another one. Choose the lead that was kept.", "CONFLICT");
    if (conversation.reviewStatus === "LEAD_CREATED" && conversation.leadId !== lead.id) throw new AppError("A lead was already created from this conversation.", "CONFLICT");
    await tx.whatsAppConversation.update({ where: { id: conversation.id }, data: { leadId: lead.id, reviewStatus: "LINKED", unread: 0 } });
    if (lead.clientId) await tx.whatsAppContact.updateMany({ where: { id: conversation.contactId, clientId: null }, data: { clientId: lead.clientId } });
    await tx.leadActivity.create({ data: { leadId: lead.id, type: "SYSTEM", body: "WhatsApp conversation linked", userId } });
    await audit(tx, { userId, action: "whatsapp.linked", entity: "WhatsAppConversation", entityId: conversation.id, summary: `Linked a WhatsApp conversation to ${code("lead", lead.number)}` });
  });
}

export async function setCategory(input: { conversationId: string; category: MessageCategory }, userId: string): Promise<void> {
  const before = await load(input.conversationId);
  await db.whatsAppConversation.update({ where: { id: before.id }, data: { category: input.category, classifiedBy: "Manual", classifiedAt: new Date() } });
  await audit(db, { userId, action: "whatsapp.category", entity: "WhatsAppConversation", entityId: before.id, summary: `Set a conversation's category to ${MESSAGE_CATEGORY[input.category]}`, before: { category: before.category, by: before.classifiedBy }, after: { category: input.category } });
}

export async function setConversationReferral(input: { conversationId: string; referralSource: ReferralSource; referralId: string | null }, userId: string): Promise<void> {
  const before = await load(input.conversationId);
  const referralId = input.referralSource === "REFERRAL_PERSON" || input.referralSource === "COLLEGE" ? input.referralId : null;
  await db.whatsAppConversation.update({ where: { id: before.id }, data: { referralSource: input.referralSource, referralId, referralEvidence: "Set by hand" } });
  await audit(db, { userId, action: "whatsapp.referral", entity: "WhatsAppConversation", entityId: before.id, summary: `Set a conversation's referral source to ${REFERRAL_SOURCE[input.referralSource]}`, before: { source: before.referralSource, referralId: before.referralId }, after: { source: input.referralSource, referralId } });
}

export async function saveConversationNotes(input: { conversationId: string; notes: string | null }): Promise<void> {
  await db.whatsAppConversation.update({ where: { id: input.conversationId }, data: { notes: input.notes } });
}

export async function markRead(conversationId: string): Promise<void> {
  await db.whatsAppConversation.updateMany({ where: { id: conversationId, unread: { gt: 0 } }, data: { unread: 0 } });
}
