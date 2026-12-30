import { z } from "zod";
import { COMMISSION_BASIS, COMMISSION_TYPE, IDEA_STAGE, keys, LEAD_ACTIVITY, LEAD_STATUS, PROJECT_CATEGORY, PROJECT_TYPE, REFERRAL_SOURCE, REFERRAL_STATUS, REFERRAL_TYPE } from "../labels";
import { confirmed, day, id, longText, optionalDay, optionalEmail, optionalEnum, optionalId, optionalMoney, optionalPhone, optionalText, refOrNew, text } from "./fields";

const person = {
  college: refOrNew,
  department: refOrNew,
  course: optionalText(100),
  academicYear: optionalText(40),
};

export const leadSchema = z
  .object({
    clientName: text("the client's name", 120),
    phone: optionalPhone,
    whatsapp: optionalPhone,
    email: optionalEmail,
    ...person,
    category: optionalEnum(keys(PROJECT_CATEGORY)),
    projectType: optionalEnum(keys(PROJECT_TYPE)),
    projectTitle: optionalText(200),
    requirements: longText(),
    ideaStage: optionalEnum(keys(IDEA_STAGE)),
    neededBy: optionalDay,
    budget: optionalMoney,
    quoted: optionalMoney,
    referralSource: z.enum(keys(REFERRAL_SOURCE)),
    referralId: optionalId,
    clientId: optionalId,
    /** The uploaded file a new enquiry was filled in from. */
    abstractId: optionalId,
    enquiryDate: day("the enquiry date"),
    assignedPartnerId: optionalId,
    followUpDate: optionalDay,
    notes: longText(),
    status: z.enum(keys(LEAD_STATUS)),
    confirmed,
  })
  .superRefine((value, ctx) => {
    if (value.referralSource === "REFERRAL_PERSON" && !value.referralId) ctx.addIssue({ code: "custom", path: ["referralId"], message: "Choose who referred this enquiry" });
    if (!value.phone && !value.whatsapp && !value.email) ctx.addIssue({ code: "custom", path: ["phone"], message: "Add a phone number, WhatsApp number or email" });
  });
export type LeadInput = z.output<typeof leadSchema>;

export const leadStatusSchema = z.object({ id: id("a lead"), status: z.enum(keys(LEAD_STATUS)), reason: optionalText(300) });

export const leadActivitySchema = z.object({
  leadId: id("a lead"),
  type: z.enum(keys(LEAD_ACTIVITY)).refine((value) => value !== "STATUS" && value !== "SYSTEM", "Choose a type"),
  body: text("what happened", 5000),
});

export const followUpSchema = z.object({ leadId: id("a lead"), dueOn: day("a follow-up date"), note: optionalText(500), partnerId: optionalId });
export const followUpDoneSchema = z.object({ id: id("a follow-up"), outcome: optionalText(500) });

export const mergeLeadsSchema = z
  .object({ keepId: id("the lead to keep"), mergeId: id("the duplicate") })
  .refine((value) => value.keepId !== value.mergeId, "Choose two different leads");

export const clientSchema = z.object({
  name: text("the client's name", 120),
  phone: optionalPhone,
  whatsapp: optionalPhone,
  email: optionalEmail,
  address: optionalText(500),
  ...person,
  notes: longText(),
  confirmed,
});
export type ClientInput = z.output<typeof clientSchema>;

export const collegeSchema = z.object({
  name: text("the college name", 160),
  location: optionalText(120),
  address: optionalText(500),
  contactName: optionalText(120),
  contactPhone: optionalPhone,
  contactEmail: optionalEmail,
  departments: z.string().max(2000).nullish().transform((value) => [...new Set((value ?? "").split(/[,\n]/).map((item) => item.trim()).filter(Boolean))].slice(0, 60)),
  notes: longText(),
});
export type CollegeInput = z.output<typeof collegeSchema>;

/** Commission settings, shared by referral profiles and project-specific overrides. */
export const commissionRuleShape = {
  commissionType: z.enum(keys(COMMISSION_TYPE)),
  rate: z.string().nullish(),
  fixed: z.string().nullish(),
  basis: z.enum(keys(COMMISSION_BASIS)),
};

export const referralSchema = z.object({
  name: text("the referral person's name", 120),
  phone: optionalPhone,
  email: optionalEmail,
  college: refOrNew,
  type: z.enum(keys(REFERRAL_TYPE)),
  status: z.enum(keys(REFERRAL_STATUS)),
  ...commissionRuleShape,
  notes: longText(),
});
export type ReferralInput = z.output<typeof referralSchema>;

export const archiveSchema = z.object({ id: id("a record"), archived: z.boolean() });
export const idSchema = z.object({ id: id("a record") });
