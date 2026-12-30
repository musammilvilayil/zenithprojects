import "server-only";
import type { ProjectStatus, TaskStatus } from "@/generated/prisma/client";
import { fromDay, todayDate, type Day } from "@/lib/dates";
import { code, DONE_PROJECT_STATUSES, PROJECT_STATUS, TASK_STATUS } from "@/lib/labels";
import type { ProjectInput, ProjectUpdateInput, TaskInput } from "@/lib/schemas/projects";
import { phoneKey } from "@/lib/text";
import { audit, changes } from "../audit";
import { findClientMatches, resolveCollege, resolveDepartment } from "../crm/service";
import { transaction, type Tx } from "../db";
import { AppError, notFound } from "../errors";
import { readRule, snapshotCommission, syncCommissionStatuses } from "../finance/commission";
import { notifyPartners } from "../notifications/notify";

const dateOrNull = (day: Day | null) => (day ? fromDay(day) : null);

async function twoPartners(tx: Tx) {
  const partners = await tx.partner.findMany({ orderBy: { position: "asc" }, select: { id: true, name: true } });
  if (partners.length !== 2) throw new AppError("The two partner accounts are not set up yet. Run the seed script first.", "NOT_CONFIGURED");
  return partners;
}

type Shares = { share1: number; hardwareShare1: number; hardwareCostRule: string; assignedPartnerIds: string[] };

function allocationRows(partners: { id: string }[], input: Shares) {
  const separate = input.hardwareCostRule === "SEPARATE_RATIO";
  return partners.map((partner, index) => {
    const pick = (first: number) => (index === 0 ? first : 10_000 - first);
    return {
      partnerId: partner.id,
      assigned: input.assignedPartnerIds.includes(partner.id),
      shareBps: pick(input.share1),
      hardwareBps: pick(separate ? input.hardwareShare1 : input.share1),
    };
  });
}

async function resolveClient(tx: Tx, input: ProjectInput, college: { collegeId: string | null; departmentId: string | null }, userId: string): Promise<string> {
  const ref = input.client!;
  if ("id" in ref) {
    const found = await tx.client.findUnique({ where: { id: ref.id }, select: { id: true } });
    if (!found) throw notFound("That client");
    return found.id;
  }
  const lead = input.leadId ? await tx.lead.findUnique({ where: { id: input.leadId } }) : null;
  const contact = { phone: input.clientPhone ?? lead?.phone ?? null, whatsapp: lead?.whatsapp ?? null, email: lead?.email ?? null };
  const match = (await findClientMatches(tx, contact))[0];
  if (match && !input.confirmed) {
    throw new AppError(`${match.name} (${code("client", match.number)}) has the same phone number or email. Choose them as the client, or confirm to add ${ref.name} as a new client.`, "CONFIRM");
  }
  const client = await tx.client.create({
    data: {
      name: ref.name,
      ...contact,
      phoneKey: phoneKey(contact.phone),
      whatsappKey: phoneKey(contact.whatsapp),
      ...college,
      course: input.course,
      academicYear: input.academicYear,
    },
  });
  await audit(tx, { userId, action: "client.created", entity: "Client", entityId: client.id, summary: `Added client ${client.name}` });
  return client.id;
}

/** Creates a project, or converts a lead when `leadId` is set. Everything happens or nothing does. */
export const createProject = (input: ProjectInput, userId: string): Promise<{ id: string; number: number }> => transaction((tx) => createProjectIn(tx, input, userId));

/** The same, as one part of a bigger save. */
export async function createProjectIn(tx: Tx, input: ProjectInput, userId: string): Promise<{ id: string; number: number }> {
  const partners = await twoPartners(tx);
  const lead = input.leadId ? await tx.lead.findUnique({ where: { id: input.leadId }, include: { project: { select: { number: true } } } }) : null;
  if (input.leadId && !lead) throw notFound("That lead");
  if (lead?.project) throw new AppError(`This lead was already converted to ${code("project", lead.project.number)}.`, "CONFLICT");
  if (lead?.mergedIntoId) throw new AppError("This lead was merged into another one. Convert that lead instead.", "CONFLICT");
  const collegeId = await resolveCollege(tx, input.college, userId);
  const departmentId = await resolveDepartment(tx, collegeId, input.department);
  const clientId = await resolveClient(tx, input, { collegeId, departmentId }, userId);
  const done = (DONE_PROJECT_STATUSES as readonly string[]).includes(input.status);
  const project = await tx.project.create({
    data: {
      name: input.name,
      description: input.description,
      category: input.category,
      projectType: input.projectType,
      clientId,
      collegeId,
      departmentId,
      course: input.course,
      academicYear: input.academicYear,
      quotedPaise: input.quoted,
      agreedPaise: input.agreed,
      referralSource: input.referralSource,
      referralId: input.referralId,
      leadId: lead?.id ?? null,
      confirmedOn: fromDay(input.confirmedOn),
      startDate: dateOrNull(input.startDate),
      deadline: dateOrNull(input.deadline),
      presentationDate: dateOrNull(input.presentationDate),
      completedOn: done ? todayDate() : null,
      progress: done ? 100 : 0,
      status: input.status,
      priority: input.priority,
      hardwareCostRule: input.hardwareCostRule,
      notes: input.notes,
      githubUrl: input.githubUrl,
      demoUrl: input.demoUrl,
      allocations: { create: allocationRows(partners, input) },
    },
  });
  if (input.referralId && input.commissionMode !== "NONE") {
    const commissionId = await snapshotCommission(tx, {
      projectId: project.id,
      referralId: input.referralId,
      override: input.commissionMode === "PROJECT" ? readRule(input, true) : null,
      customBasis: input.customBasis,
    });
    if (commissionId) {
      await notifyPartners(tx, {
        type: "COMMISSION_PENDING",
        title: "Commission waiting for approval",
        body: `${code("project", project.number)} ${project.name}`,
        href: `/projects/${project.id}?tab=finance`,
        dedupeKey: `commission:${commissionId}`,
      });
    }
  }
  if (lead) {
    await tx.lead.update({ where: { id: lead.id }, data: { status: "CONFIRMED", clientId } });
    await tx.document.updateMany({ where: { leadId: lead.id, projectId: null }, data: { projectId: project.id, clientId } });
    await tx.leadActivity.create({ data: { leadId: lead.id, type: "SYSTEM", body: `Converted to project ${code("project", project.number)} ${project.name}`, userId } });
    await tx.whatsAppContact.updateMany({ where: { conversation: { leadId: lead.id }, clientId: null }, data: { clientId } });
    await audit(tx, {
      userId,
      action: "lead.converted",
      entity: "Lead",
      entityId: lead.id,
      projectId: project.id,
      summary: `Converted ${code("lead", lead.number)} ${lead.clientName} to ${code("project", project.number)}`,
      before: { status: lead.status },
      after: { status: "CONFIRMED", project: code("project", project.number) },
    });
  }
  // The abstract the form was filled in from. With an enquiry it moved over with the other files above.
  if (input.abstractId) await tx.document.updateMany({ where: { id: input.abstractId, status: "READY", category: "ABSTRACT", projectId: null, leadId: null }, data: { projectId: project.id, clientId } });
  await audit(tx, {
    userId,
    action: "project.created",
    entity: "Project",
    entityId: project.id,
    projectId: project.id,
    summary: `Created project ${code("project", project.number)} ${project.name}`,
    after: { agreedPaise: project.agreedPaise, status: project.status, deadline: input.deadline, share1: input.share1 },
  });
  return { id: project.id, number: project.number };
}

export async function updateProject(input: ProjectUpdateInput, userId: string): Promise<{ id: string }> {
  return transaction(async (tx) => {
    const partners = await twoPartners(tx);
    const before = await tx.project.findUnique({ where: { id: input.id }, include: { allocations: true, _count: { select: { payments: true } } } });
    if (!before) throw notFound("That project");
    if (input.clientId !== before.clientId && before._count.payments) {
      throw new AppError("Payments are already recorded for this client, so the client cannot be changed.", "CONFLICT", { clientId: "Payments are already recorded for this client" });
    }
    const collegeId = await resolveCollege(tx, input.college, userId);
    const departmentId = await resolveDepartment(tx, collegeId, input.department);
    const done = (DONE_PROJECT_STATUSES as readonly string[]).includes(input.status);
    const data = {
      name: input.name,
      description: input.description,
      category: input.category,
      projectType: input.projectType,
      clientId: input.clientId,
      collegeId,
      departmentId,
      course: input.course,
      academicYear: input.academicYear,
      quotedPaise: input.quoted,
      agreedPaise: input.agreed,
      referralSource: input.referralSource,
      referralId: input.referralId,
      confirmedOn: fromDay(input.confirmedOn),
      startDate: dateOrNull(input.startDate),
      deadline: dateOrNull(input.deadline),
      presentationDate: dateOrNull(input.presentationDate),
      completedOn: done ? (before.completedOn ?? todayDate()) : null,
      status: input.status,
      priority: input.priority,
      hardwareCostRule: input.hardwareCostRule,
      notes: input.notes,
      githubUrl: input.githubUrl,
      demoUrl: input.demoUrl,
    };
    await tx.project.update({ where: { id: before.id }, data });
    const rows = allocationRows(partners, input);
    for (const { partnerId, ...row } of rows) {
      await tx.projectPartnerAllocation.upsert({ where: { projectId_partnerId: { projectId: before.id, partnerId } }, create: { projectId: before.id, partnerId, ...row }, update: row });
    }
    await syncCommissionStatuses(tx, before.id);
    const shareOf = (list: { partnerId: string; shareBps: number; hardwareBps: number }[]) => {
      const first = list.find((item) => item.partnerId === partners[0]!.id);
      return { partner1ShareBps: first?.shareBps ?? null, partner1HardwareBps: first?.hardwareBps ?? null };
    };
    const difference = changes({ ...before, ...shareOf(before.allocations) } as Record<string, unknown>, { ...data, ...shareOf(rows) });
    if (difference) {
      await audit(tx, { userId, action: "project.updated", entity: "Project", entityId: before.id, projectId: before.id, summary: `Updated project ${code("project", before.number)} ${data.name}`, ...difference });
    }
    if (data.status !== before.status) await statusSideEffects(tx, { id: before.id, number: before.number, name: data.name }, data.status);
    return { id: before.id };
  });
}

async function statusSideEffects(tx: Tx, project: { id: string; number: number; name: string }, status: ProjectStatus): Promise<void> {
  if (status === "COMPLETED") await tx.project.update({ where: { id: project.id }, data: { progress: 100 } });
  if (status === "READY_FOR_PRESENTATION") {
    await notifyPartners(tx, {
      type: "READY_FOR_PRESENTATION",
      title: `Ready for presentation: ${project.name}`,
      body: code("project", project.number),
      href: `/projects/${project.id}`,
      dedupeKey: `ready:${project.id}:${todayDate().toISOString().slice(0, 10)}`,
    });
  }
}

export async function setProjectStatus(input: { id: string; status: ProjectStatus }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: input.id } });
    if (!project) throw notFound("That project");
    if (project.status === input.status) return;
    const done = (DONE_PROJECT_STATUSES as readonly string[]).includes(input.status);
    await tx.project.update({ where: { id: project.id }, data: { status: input.status, completedOn: done ? (project.completedOn ?? todayDate()) : null } });
    await statusSideEffects(tx, project, input.status);
    await audit(tx, {
      userId,
      action: input.status === "COMPLETED" ? "project.completed" : "project.status",
      entity: "Project",
      entityId: project.id,
      projectId: project.id,
      summary: `Moved ${code("project", project.number)} ${project.name} to ${PROJECT_STATUS[input.status]}`,
      before: { status: project.status },
      after: { status: input.status },
    });
  });
}

// ---------------------------------------------------------------- Tasks

/** Share of finished work, counting a task with subtasks by its subtasks. */
async function refreshProgress(tx: Tx, projectId: string | null): Promise<void> {
  if (!projectId) return;
  const project = await tx.project.findUnique({ where: { id: projectId }, select: { autoProgress: true, status: true, progress: true } });
  if (!project?.autoProgress || project.status === "COMPLETED") return;
  const leaves = await tx.projectTask.findMany({ where: { projectId, subtasks: { none: {} } }, select: { status: true } });
  const progress = leaves.length ? Math.round((leaves.filter((task) => task.status === "COMPLETED").length * 100) / leaves.length) : 0;
  if (progress !== project.progress) await tx.project.update({ where: { id: projectId }, data: { progress } });
}

export async function saveTask(id: string | null, input: TaskInput, userId: string): Promise<{ id: string }> {
  return transaction(async (tx) => {
    const before = id ? await tx.projectTask.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("That task");
    const parent = input.parentId ? await tx.projectTask.findUnique({ where: { id: input.parentId }, select: { id: true, projectId: true, parentId: true } }) : null;
    if (input.parentId && !parent) throw notFound("The parent task");
    if (parent?.parentId) throw new AppError("Subtasks can only be one level deep.", "INVALID");
    if (parent && parent.id === id) throw new AppError("A task cannot be its own subtask.", "INVALID");
    const { estimate, actual, startDate, dueDate, ...fields } = input;
    const projectId = parent ? parent.projectId : input.projectId;
    const data = {
      ...fields,
      projectId,
      parentId: parent?.id ?? null,
      startDate: dateOrNull(startDate),
      dueDate: dateOrNull(dueDate),
      estimatedMinutes: estimate,
      actualMinutes: actual,
      completedAt: input.status === "COMPLETED" ? (before?.completedAt ?? new Date()) : null,
    };
    const task = id ? await tx.projectTask.update({ where: { id }, data }) : await tx.projectTask.create({ data });
    if (id) await tx.projectTask.updateMany({ where: { parentId: id }, data: { projectId } });
    await refreshProgress(tx, projectId);
    if (before && before.projectId !== projectId) await refreshProgress(tx, before.projectId);
    const difference = before ? changes(before, data) : { after: { title: data.title, dueDate, priority: data.priority } };
    if (difference) {
      await audit(tx, { userId, action: id ? "task.updated" : "task.created", entity: "ProjectTask", entityId: task.id, projectId, summary: `${id ? "Updated" : "Added"} task ${code("task", task.number)} ${task.title}`, ...difference });
    }
    return { id: task.id };
  });
}

export async function setTaskStatus(input: { id: string; status: TaskStatus }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const task = await tx.projectTask.findUnique({ where: { id: input.id } });
    if (!task) throw notFound("That task");
    if (task.status === input.status) return;
    await tx.projectTask.update({ where: { id: task.id }, data: { status: input.status, completedAt: input.status === "COMPLETED" ? new Date() : null } });
    await refreshProgress(tx, task.projectId);
    await audit(tx, {
      userId,
      action: "task.status",
      entity: "ProjectTask",
      entityId: task.id,
      projectId: task.projectId,
      summary: `Moved ${code("task", task.number)} ${task.title} to ${TASK_STATUS[input.status]}`,
      before: { status: task.status },
      after: { status: input.status },
    });
  });
}

export async function deleteTask(id: string, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const task = await tx.projectTask.findUnique({ where: { id } });
    if (!task) throw notFound("That task");
    await tx.projectTask.delete({ where: { id } });
    await refreshProgress(tx, task.projectId);
    await audit(tx, { userId, action: "task.deleted", entity: "ProjectTask", entityId: id, projectId: task.projectId, summary: `Deleted task ${code("task", task.number)} ${task.title}`, before: task });
  });
}
