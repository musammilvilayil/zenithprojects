"use server";

import { z } from "zod";
import { fromDay } from "@/lib/dates";
import { PAYMENT_TYPE } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { archiveSchema, idSchema } from "@/lib/schemas/crm";
import { installmentSchema } from "@/lib/schemas/finance";
import { checklistAddSchema, checklistToggleSchema, commentSchema, convertLeadSchema, milestoneSchema, milestoneToggleSchema, projectCommissionSchema, projectProgressSchema, projectSchema, projectStatusSchema, projectUpdateSchema, readAbstractSchema, taskSchema, taskStatusSchema } from "@/lib/schemas/projects";
import { readForProject } from "@/server/abstracts/project-details";
import { action } from "@/server/action";
import { audit } from "@/server/audit";
import { transaction } from "@/server/db";
import { notFound } from "@/server/errors";
import { addCommission, readRule } from "@/server/finance/commission";
import * as projects from "@/server/projects/service";
import { convertLead as convert } from "@/server/projects/convert";

export const readAbstractForProject = action("projects.manage", readAbstractSchema, ({ documentId }, user) => readForProject(documentId, user.id));
export const createProject = action("projects.manage", projectSchema, (input, user) => projects.createProject(input, user.id));
export const convertLead = action("projects.manage", convertLeadSchema, (input, user) => convert(input, user.id));
export const updateProject = action("projects.manage", projectUpdateSchema, (input, user) => projects.updateProject(input, user.id));
export const setProjectStatus = action("projects.manage", projectStatusSchema, (input, user) => projects.setProjectStatus(input, user.id));

export const setProjectProgress = action("projects.manage", projectProgressSchema, ({ id, autoProgress, progress }, user) =>
  transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id }, select: { name: true, progress: true, autoProgress: true, tasks: { where: { parentId: null }, select: { status: true } } } });
    if (!project) throw notFound("That project");
    const done = project.tasks.filter((task) => task.status === "COMPLETED").length;
    const next = autoProgress ? (project.tasks.length ? Math.round((done / project.tasks.length) * 100) : project.progress) : progress;
    await tx.project.update({ where: { id }, data: { autoProgress, progress: next } });
    await audit(tx, { userId: user.id, action: "project.progress", entity: "Project", entityId: id, projectId: id, summary: `Progress of ${project.name} set to ${next}%`, before: { progress: project.progress, autoProgress: project.autoProgress }, after: { progress: next, autoProgress } });
    return null;
  }),
);

export const archiveProject = action("projects.manage", archiveSchema, ({ id, archived }, user) =>
  transaction(async (tx) => {
    const project = await tx.project.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId: user.id, action: archived ? "project.archived" : "project.restored", entity: "Project", entityId: id, projectId: id, summary: `${archived ? "Archived" : "Restored"} project ${project.name}` });
    return null;
  }),
);

export const addProjectCommission = action("finance.record", projectCommissionSchema, async (input, user) => {
  await addCommission({ projectId: input.projectId, referralId: input.referralId, override: input.commissionMode === "PROJECT" ? readRule(input, true) : null, customBasis: input.customBasis }, user.id);
  return null;
});

export const saveTask = action("projects.manage", taskSchema.and(z.object({ id: z.string().max(60).nullish() })), ({ id, ...input }, user) => projects.saveTask(id || null, input, user.id));
export const setTaskStatus = action("projects.manage", taskStatusSchema, (input, user) => projects.setTaskStatus(input, user.id));
export const deleteTask = action("projects.manage", idSchema, async ({ id }, user) => {
  await projects.deleteTask(id, user.id);
  return null;
});

export const addChecklistItem = action("projects.manage", checklistAddSchema, ({ taskId, text }) =>
  transaction(async (tx) => {
    const position = await tx.taskChecklistItem.count({ where: { taskId } });
    await tx.taskChecklistItem.create({ data: { taskId, text, position } });
    return null;
  }),
);
export const toggleChecklistItem = action("projects.manage", checklistToggleSchema, ({ id, done }) =>
  transaction(async (tx) => {
    await tx.taskChecklistItem.update({ where: { id }, data: { done } });
    return null;
  }),
);
export const deleteChecklistItem = action("projects.manage", idSchema, ({ id }) =>
  transaction(async (tx) => {
    await tx.taskChecklistItem.delete({ where: { id } });
    return null;
  }),
);

export const addTaskComment = action("projects.manage", commentSchema, ({ taskId, body }, user) =>
  transaction(async (tx) => {
    const task = await tx.projectTask.findUnique({ where: { id: taskId }, select: { title: true, projectId: true } });
    if (!task) throw notFound("That task");
    await tx.taskComment.create({ data: { taskId, body, userId: user.id } });
    await audit(tx, { userId: user.id, action: "task.commented", entity: "ProjectTask", entityId: taskId, projectId: task.projectId, summary: `Commented on task ${task.title}` });
    return null;
  }),
);

export const addMilestone = action("projects.manage", milestoneSchema, ({ projectId, title, dueDate }, user) =>
  transaction(async (tx) => {
    const row = await tx.milestone.create({ data: { projectId, title, dueDate: dueDate ? fromDay(dueDate) : null } });
    await audit(tx, { userId: user.id, action: "milestone.created", entity: "Milestone", entityId: row.id, projectId, summary: `Added milestone ${title}` });
    return null;
  }),
);
export const toggleMilestone = action("projects.manage", milestoneToggleSchema, ({ id, done }, user) =>
  transaction(async (tx) => {
    const row = await tx.milestone.update({ where: { id }, data: { completedAt: done ? new Date() : null } });
    await audit(tx, { userId: user.id, action: done ? "milestone.completed" : "milestone.reopened", entity: "Milestone", entityId: id, projectId: row.projectId, summary: `${done ? "Completed" : "Reopened"} milestone ${row.title}` });
    return null;
  }),
);
export const deleteMilestone = action("projects.manage", idSchema, ({ id }, user) =>
  transaction(async (tx) => {
    const row = await tx.milestone.delete({ where: { id } });
    await audit(tx, { userId: user.id, action: "milestone.deleted", entity: "Milestone", entityId: id, projectId: row.projectId, summary: `Deleted milestone ${row.title}` });
    return null;
  }),
);

/** The payment plan is only a plan. It can be edited freely; payments themselves cannot. */
export const addInstallment = action("finance.record", installmentSchema, ({ projectId, type, label, amount, dueOn }, user) =>
  transaction(async (tx) => {
    const position = await tx.paymentInstallment.count({ where: { projectId } });
    const row = await tx.paymentInstallment.create({ data: { projectId, type, label, amountPaise: amount, dueOn: dueOn ? fromDay(dueOn) : null, position } });
    await audit(tx, { userId: user.id, action: "installment.created", entity: "PaymentInstallment", entityId: row.id, projectId, summary: `Planned ${label ?? PAYMENT_TYPE[type]} of ${formatMoney(amount)}`, after: row });
    return null;
  }),
);
export const deleteInstallment = action("finance.record", idSchema, ({ id }, user) =>
  transaction(async (tx) => {
    const row = await tx.paymentInstallment.delete({ where: { id } });
    await audit(tx, { userId: user.id, action: "installment.deleted", entity: "PaymentInstallment", entityId: id, projectId: row.projectId, summary: `Removed planned ${row.label ?? PAYMENT_TYPE[row.type]} of ${formatMoney(row.amountPaise)}`, before: row });
    return null;
  }),
);
