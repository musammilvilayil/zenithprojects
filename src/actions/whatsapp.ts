"use server";

import { categorySchema, conversationIdSchema, conversationNotesSchema, conversationReferralSchema, linkLeadSchema, manualConversationSchema, manualMessageSchema, replySchema, reviewSchema, templateReplySchema } from "@/lib/schemas/whatsapp";
import { action } from "@/server/action";
import { enforce } from "@/server/rate-limit";
import * as inbox from "@/server/whatsapp/inbox";
import { classifyConversation } from "@/server/whatsapp/webhook";

export const sendReply = action("whatsapp.manage", replySchema, async (input, user) => {
  await enforce(`whatsapp:send:${user.id}`, 60, 60);
  await inbox.sendReply(input, user.id);
  return null;
});
export const sendTemplateReply = action("whatsapp.manage", templateReplySchema, async (input, user) => {
  await enforce(`whatsapp:send:${user.id}`, 60, 60);
  await inbox.sendTemplateReply(input, user.id);
  return null;
});
export const addManualMessage = action("whatsapp.manage", manualMessageSchema, (input, user) => inbox.addManualMessage(input, user.id));
export const startManualConversation = action("whatsapp.manage", manualConversationSchema, async (input, user) => ({ id: await inbox.startManualConversation(input, user.id) }));
export const setReview = action("whatsapp.manage", reviewSchema, (input, user) => inbox.setReview(input, user.id));
export const linkLead = action("whatsapp.manage", linkLeadSchema, (input, user) => inbox.linkLead(input, user.id));
export const setCategory = action("whatsapp.manage", categorySchema, (input, user) => inbox.setCategory(input, user.id));
export const setConversationReferral = action("whatsapp.manage", conversationReferralSchema, (input, user) => inbox.setConversationReferral(input, user.id));
export const saveConversationNotes = action("whatsapp.manage", conversationNotesSchema, (input) => inbox.saveConversationNotes(input));
export const markRead = action("whatsapp.manage", conversationIdSchema, ({ conversationId }) => inbox.markRead(conversationId));
export const classifyAgain = action("whatsapp.manage", conversationIdSchema, async ({ conversationId }, user) => {
  await enforce(`ai:${user.id}`, 30, 600);
  return { by: await classifyConversation(conversationId, { force: true }) };
});
