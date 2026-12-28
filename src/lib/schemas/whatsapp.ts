import { z } from "zod";
import { keys, MESSAGE_CATEGORY, REFERRAL_SOURCE } from "../labels";
import { id, longText, optionalId, optionalPhone, optionalText, text } from "./fields";

export const replySchema = z.object({ conversationId: id("a conversation"), body: text("a message", 4096) });
export const templateReplySchema = z.object({
  conversationId: id("a conversation"),
  name: z.string().min(1, "Choose a template").max(512),
  language: z.string().min(2).max(20),
  preview: z.string().max(2000),
  values: z.array(z.string().trim().min(1, "Fill in every blank").max(1000)).max(20),
});
export const manualMessageSchema = z.object({ conversationId: id("a conversation"), direction: z.enum(["INBOUND", "OUTBOUND"]), body: text("the message", 5000) });
export const manualConversationSchema = z
  .object({ name: optionalText(120), phone: optionalPhone, body: text("what they wrote", 5000) })
  .superRefine((value, ctx) => {
    if (!value.phone) ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter their WhatsApp number" });
  });
export const reviewSchema = z.object({ conversationId: id("a conversation"), status: z.enum(["PENDING", "REJECTED", "EXISTING_CLIENT"]), clientId: optionalId });
export const linkLeadSchema = z.object({ conversationId: id("a conversation"), leadId: id("a lead") });
export const categorySchema = z.object({ conversationId: id("a conversation"), category: z.enum(keys(MESSAGE_CATEGORY)) });
export const conversationReferralSchema = z
  .object({ conversationId: id("a conversation"), referralSource: z.enum(keys(REFERRAL_SOURCE)), referralId: optionalId })
  .superRefine((value, ctx) => {
    if (value.referralSource === "REFERRAL_PERSON" && !value.referralId) ctx.addIssue({ code: "custom", path: ["referralId"], message: "Choose who referred them" });
  });
export const conversationNotesSchema = z.object({ conversationId: id("a conversation"), notes: longText(5000) });
export const conversationIdSchema = z.object({ conversationId: id("a conversation") });
export const onboardingSchema = z.object({ code: z.string().min(10).max(4000), businessAccountId: z.string().regex(/^\d{5,30}$/), phoneNumberId: z.string().regex(/^\d{5,30}$/) });
