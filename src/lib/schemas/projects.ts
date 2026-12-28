import { z } from "zod";
import { COMMISSION_BASIS, COMMISSION_TYPE, HARDWARE_RULE, keys, PRIORITY, PROJECT_CATEGORY, PROJECT_STATUS, PROJECT_TYPE, REFERRAL_SOURCE, TASK_STATUS } from "../labels";
import { confirmed, day, id, longText, money, optionalDay, optionalHours, optionalId, optionalMoney, optionalPhone, optionalText, optionalUrl, percent, refOrNew, text } from "./fields";

const base = {
  name: text("the project name", 200),
  description: longText(),
  category: z.enum(keys(PROJECT_CATEGORY)),
  projectType: z.enum(keys(PROJECT_TYPE)),
  college: refOrNew,
  department: refOrNew,
  course: optionalText(100),
  academicYear: optionalText(40),
  quoted: optionalMoney,
  agreed: money("the agreed amount", { allowZero: true }),
  referralSource: z.enum(keys(REFERRAL_SOURCE)),
  referralId: optionalId,
  confirmedOn: day("the confirmation date"),
  startDate: optionalDay,
  deadline: optionalDay,
  presentationDate: optionalDay,
  status: z.enum(keys(PROJECT_STATUS)),
  priority: z.enum(keys(PRIORITY)),
  assignedPartnerIds: z.array(z.string().max(60)).max(2),
  share1: percent,
  hardwareCostRule: z.enum(keys(HARDWARE_RULE)),
  hardwareShare1: percent,
  githubUrl: optionalUrl,
  demoUrl: optionalUrl,
  notes: longText(),
  confirmed,
};

/** How this project's commission is set: the referral's current rate, or a rate only for this project. */
const commission = {
  commissionMode: z.enum(["DEFAULT", "PROJECT", "NONE"]),
  commissionType: z.enum(keys(COMMISSION_TYPE)),
  rate: z.string().nullish(),
  fixed: z.string().nullish(),
  basis: z.enum(keys(COMMISSION_BASIS)),
  customBasis: optionalMoney,
};

function checkProject(value: { referralSource: string; referralId: string | null; startDate: string | null; deadline: string | null }, ctx: z.RefinementCtx) {
  if (value.referralSource === "REFERRAL_PERSON" && !value.referralId) ctx.addIssue({ code: "custom", path: ["referralId"], message: "Choose who referred this project" });
  if (value.startDate && value.deadline && value.deadline < value.startDate) ctx.addIssue({ code: "custom", path: ["deadline"], message: "The deadline is before the start date" });
}

export const projectSchema = z
  .object({
    ...base,
    ...commission,
    client: refOrNew,
    clientPhone: optionalPhone,
    leadId: optionalId,
    abstractId: optionalId,
  })
  .superRefine((value, ctx) => {
    if (!value.client) ctx.addIssue({ code: "custom", path: ["client"], message: "Choose a client, or type a new name" });
    checkProject(value, ctx);
  });
export type ProjectInput = z.output<typeof projectSchema>;

export const projectUpdateSchema = z.object({ id: id("a project"), ...base, clientId: id("a client") }).superRefine(checkProject);
export type ProjectUpdateInput = z.output<typeof projectUpdateSchema>;

export const readAbstractSchema = z.object({ documentId: id("an abstract") });

export const projectStatusSchema = z.object({ id: id("a project"), status: z.enum(keys(PROJECT_STATUS)) });

export const projectProgressSchema = z.object({ id: id("a project"), autoProgress: z.boolean(), progress: z.coerce.number().int().min(0).max(100) });

export const projectCommissionSchema = z.object({ projectId: id("a project"), referralId: id("a referral person"), ...commission, commissionMode: z.enum(["DEFAULT", "PROJECT"]) });

export const taskSchema = z
  .object({
    title: text("a title", 200),
    description: longText(),
    projectId: optionalId,
    parentId: optionalId,
    assigneeId: optionalId,
    startDate: optionalDay,
    dueDate: optionalDay,
    priority: z.enum(keys(PRIORITY)),
    status: z.enum(keys(TASK_STATUS)),
    estimate: optionalHours,
    actual: optionalHours,
  })
  .superRefine((value, ctx) => {
    if (value.startDate && value.dueDate && value.dueDate < value.startDate) ctx.addIssue({ code: "custom", path: ["dueDate"], message: "The due date is before the start date" });
  });
export type TaskInput = z.output<typeof taskSchema>;

export const taskStatusSchema = z.object({ id: id("a task"), status: z.enum(keys(TASK_STATUS)) });
export const checklistAddSchema = z.object({ taskId: id("a task"), text: text("a checklist item", 300) });
export const checklistToggleSchema = z.object({ id: id("an item"), done: z.boolean() });
export const commentSchema = z.object({ taskId: id("a task"), body: text("a comment", 3000) });
export const milestoneSchema = z.object({ projectId: id("a project"), title: text("a title", 200), dueDate: optionalDay });
export const milestoneToggleSchema = z.object({ id: id("a milestone"), done: z.boolean() });
