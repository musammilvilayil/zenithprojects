import "server-only";
import type { Lead, Prisma } from "@/generated/prisma/client";
import { fromDay, formatDay, toDay } from "@/lib/dates";
import { code, LEAD_STATUS } from "@/lib/labels";
import type { ClientInput, CollegeInput, LeadInput, ReferralInput } from "@/lib/schemas/crm";
import type { RefOrNew } from "@/lib/schemas/fields";
import { nameKey, phoneKey, similarity } from "@/lib/text";
import { audit, changes } from "../audit";
import { transaction, type Db, type Tx } from "../db";
import { AppError, notFound } from "../errors";
import { currentRule, describeRule, readRule } from "../finance/commission";
import { notifyPartners } from "../notifications/notify";

// ---------------------------------------------------------------- Colleges and departments

/** Uses the picked college, or finds/creates one by name, so typing a known name never makes a second copy. */
export async function resolveCollege(tx: Tx, ref: RefOrNew, userId: string | null): Promise<string | null> {
  if (!ref) return null;
  if ("id" in ref) {
    const found = await tx.college.findUnique({ where: { id: ref.id }, select: { id: true } });
    if (!found) throw notFound("That college");
    return found.id;
  }
  const key = nameKey(ref.name);
  if (!key) return null;
  const existing = await tx.college.findUnique({ where: { nameKey: key }, select: { id: true } });
  if (existing) return existing.id;
  const created = await tx.college.create({ data: { name: ref.name, nameKey: key } });
  await audit(tx, { userId, action: "college.created", entity: "College", entityId: created.id, summary: `Added college ${created.name}` });
  return created.id;
}

export async function resolveDepartment(tx: Tx, collegeId: string | null, ref: RefOrNew): Promise<string | null> {
  if (!ref) return null;
  if (!collegeId) throw new AppError("Check the highlighted fields.", "INVALID", { department: "Choose a college first" });
  if ("id" in ref) {
    const found = await tx.department.findFirst({ where: { id: ref.id, collegeId }, select: { id: true } });
    // The college was changed after the department was picked.
    if (!found) throw new AppError("Check the highlighted fields.", "INVALID", { department: "This department belongs to another college" });
    return found.id;
  }
  const key = nameKey(ref.name);
  if (!key) return null;
  const department = await tx.department.upsert({
    where: { collegeId_nameKey: { collegeId, nameKey: key } },
    create: { collegeId, name: ref.name, nameKey: key },
    update: {},
  });
  return department.id;
}

export async function saveCollege(id: string | null, input: CollegeInput, userId: string): Promise<string> {
  return transaction(async (tx) => {
    const key = nameKey(input.name);
    const twin = await tx.college.findUnique({ where: { nameKey: key }, select: { id: true, name: true } });
    if (twin && twin.id !== id) throw new AppError(`${twin.name} is already in the list.`, "CONFLICT", { name: "This college already exists" });
    const { departments, ...fields } = input;
    const data = { ...fields, nameKey: key };
    const before = id ? await tx.college.findUnique({ where: { id }, include: { departments: true } }) : null;
    if (id && !before) throw notFound("That college");
    const college = id ? await tx.college.update({ where: { id }, data }) : await tx.college.create({ data });
    const wanted = new Map(departments.map((name) => [nameKey(name), name]));
    for (const [departmentKey, name] of wanted) {
      await tx.department.upsert({ where: { collegeId_nameKey: { collegeId: college.id, nameKey: departmentKey } }, create: { collegeId: college.id, name, nameKey: departmentKey }, update: { name } });
    }
    if (before) {
      const removed = before.departments.filter((item) => !wanted.has(item.nameKey)).map((item) => item.id);
      if (removed.length) {
        const used = await tx.department.findFirst({
          where: { id: { in: removed }, OR: [{ clients: { some: {} } }, { leads: { some: {} } }, { projects: { some: {} } }] },
          select: { name: true },
        });
        if (used) throw new AppError("Check the highlighted fields.", "CONFLICT", { departments: `${used.name} is used by clients or projects, so it cannot be removed` });
        await tx.department.deleteMany({ where: { id: { in: removed } } });
      }
    }
    await audit(tx, {
      userId,
      action: id ? "college.updated" : "college.created",
      entity: "College",
      entityId: college.id,
      summary: `${id ? "Updated" : "Added"} college ${college.name}`,
      ...(before ? (changes(before, data) ?? {}) : { after: data }),
    });
    return college.id;
  });
}

// ---------------------------------------------------------------- Clients

export async function findClientMatches(client: Db, person: { phone?: string | null; whatsapp?: string | null; email?: string | null }, exceptId?: string | null) {
  const numbers = [phoneKey(person.phone), phoneKey(person.whatsapp)].filter((value): value is string => !!value);
  const or: Prisma.ClientWhereInput[] = [];
  if (numbers.length) or.push({ phoneKey: { in: numbers } }, { whatsappKey: { in: numbers } });
  if (person.email) or.push({ email: person.email });
  if (!or.length) return [];
  return client.client.findMany({ where: { OR: or, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true, number: true, name: true, phone: true }, take: 5 });
}

export async function saveClient(id: string | null, input: ClientInput, userId: string): Promise<string> {
  return transaction(async (tx) => {
    const { college, department, confirmed, ...fields } = input;
    const matches = await findClientMatches(tx, input, id);
    if (matches[0] && !confirmed) {
      throw new AppError(`${matches[0].name} (${code("client", matches[0].number)}) has the same phone number or email. Save this as a separate client?`, "CONFIRM");
    }
    const collegeId = await resolveCollege(tx, college, userId);
    const departmentId = await resolveDepartment(tx, collegeId, department);
    const data = { ...fields, collegeId, departmentId, phoneKey: phoneKey(input.phone), whatsappKey: phoneKey(input.whatsapp) };
    const before = id ? await tx.client.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("That client");
    const client = id ? await tx.client.update({ where: { id }, data }) : await tx.client.create({ data });
    await audit(tx, {
      userId,
      action: id ? "client.updated" : "client.created",
      entity: "Client",
      entityId: client.id,
      summary: `${id ? "Updated" : "Added"} client ${client.name}`,
      ...(before ? (changes(before, data) ?? {}) : { after: data }),
    });
    return client.id;
  });
}

// ---------------------------------------------------------------- Leads

export interface DuplicateMatch {
  id: string;
  number: number;
  clientName: string;
  status: Lead["status"];
  reason: string;
  strong: boolean;
}

type Person = Pick<Lead, "phoneKey" | "whatsappKey" | "email" | "clientName" | "collegeId">;

/** Why two leads look like the same person. `strong` means a shared number or email, not just a similar name. */
export function duplicateReason(a: Person, b: Person): { reason: string; strong: boolean } | null {
  const left = [a.phoneKey, a.whatsappKey].filter(Boolean);
  const right = [b.phoneKey, b.whatsappKey].filter(Boolean);
  if (left.some((value) => right.includes(value))) return { reason: "Same phone number", strong: true };
  if (a.email && a.email === b.email) return { reason: "Same email", strong: true };
  if (a.collegeId && a.collegeId === b.collegeId && similarity(a.clientName, b.clientName) >= 0.8) return { reason: "Same name and college", strong: false };
  return null;
}

export async function findDuplicateLeads(client: Db, person: Person, exceptId?: string | null): Promise<DuplicateMatch[]> {
  const numbers = [person.phoneKey, person.whatsappKey].filter((value): value is string => !!value);
  const or: Prisma.LeadWhereInput[] = [];
  if (numbers.length) or.push({ phoneKey: { in: numbers } }, { whatsappKey: { in: numbers } });
  if (person.email) or.push({ email: person.email });
  if (person.collegeId) or.push({ collegeId: person.collegeId });
  if (!or.length) return [];
  const candidates = await client.lead.findMany({ where: { OR: or, mergedIntoId: null, ...(exceptId ? { id: { not: exceptId } } : {}) }, orderBy: { createdAt: "desc" }, take: 200 });
  return candidates
    .map((lead) => ({ lead, match: duplicateReason(person, lead) }))
    .filter((item): item is { lead: Lead; match: { reason: string; strong: boolean } } => !!item.match)
    .sort((a, b) => Number(b.match.strong) - Number(a.match.strong))
    .slice(0, 10)
    .map(({ lead, match }) => ({ id: lead.id, number: lead.number, clientName: lead.clientName, status: lead.status, ...match }));
}

async function leadData(tx: Tx, input: LeadInput, userId: string) {
  const collegeId = await resolveCollege(tx, input.college, userId);
  const departmentId = await resolveDepartment(tx, collegeId, input.department);
  return {
    clientName: input.clientName,
    phone: input.phone,
    phoneKey: phoneKey(input.phone),
    whatsapp: input.whatsapp,
    whatsappKey: phoneKey(input.whatsapp),
    email: input.email,
    collegeId,
    departmentId,
    course: input.course,
    academicYear: input.academicYear,
    category: input.category,
    projectType: input.projectType,
    projectTitle: input.projectTitle,
    requirements: input.requirements,
    ideaStage: input.ideaStage,
    neededBy: input.neededBy ? fromDay(input.neededBy) : null,
    budgetPaise: input.budget,
    quotedPaise: input.quoted,
    referralSource: input.referralSource,
    referralId: input.referralSource === "REFERRAL_PERSON" || input.referralSource === "COLLEGE" ? input.referralId : null,
    clientId: input.clientId,
    enquiryDate: fromDay(input.enquiryDate),
    assignedPartnerId: input.assignedPartnerId,
    notes: input.notes,
    status: input.status,
  };
}

export async function createLead(input: LeadInput, userId: string, options: { conversationId?: string } = {}): Promise<{ id: string; number: number }> {
  return transaction(async (tx) => {
    const data = await leadData(tx, input, userId);
    const duplicate = (await findDuplicateLeads(tx, data)).find((item) => item.strong);
    if (duplicate && !input.confirmed) {
      throw new AppError(`${duplicate.clientName} (${code("lead", duplicate.number)}, ${LEAD_STATUS[duplicate.status]}) has the ${duplicate.reason.toLowerCase()}. Create a separate lead anyway?`, "CONFIRM");
    }
    const clientId = data.clientId ?? (await findClientMatches(tx, input))[0]?.id ?? null;
    const lead = await tx.lead.create({ data: { ...data, clientId } });
    if (input.abstractId) await tx.document.updateMany({ where: { id: input.abstractId, status: "READY", category: "ABSTRACT", projectId: null, leadId: null }, data: { leadId: lead.id, clientId } });
    await tx.leadActivity.create({ data: { leadId: lead.id, type: "SYSTEM", body: options.conversationId ? "Lead created from a reviewed WhatsApp conversation" : "Lead created", userId } });
    if (input.followUpDate) {
      await tx.followUp.create({ data: { leadId: lead.id, dueOn: fromDay(input.followUpDate), partnerId: input.assignedPartnerId } });
    }
    if (options.conversationId) {
      const linked = await tx.whatsAppConversation.updateMany({
        where: { id: options.conversationId, reviewStatus: { not: "LEAD_CREATED" } },
        data: { leadId: lead.id, reviewStatus: "LEAD_CREATED", unread: 0 },
      });
      if (!linked.count) throw new AppError("This conversation already has a lead.", "CONFLICT");
    }
    await audit(tx, { userId, action: "lead.created", entity: "Lead", entityId: lead.id, summary: `Created lead ${code("lead", lead.number)} ${lead.clientName}`, after: data });
    await notifyPartners(
      tx,
      { type: "NEW_LEAD", title: `New lead: ${lead.clientName}`, body: input.requirements?.slice(0, 120) ?? null, href: `/enquiries/${lead.id}`, dedupeKey: `lead:${lead.id}` },
      { exceptUserId: userId },
    );
    return { id: lead.id, number: lead.number };
  });
}

export async function updateLead(id: string, input: LeadInput, userId: string): Promise<{ id: string }> {
  return transaction(async (tx) => {
    const before = await tx.lead.findUnique({ where: { id }, include: { followUps: { where: { doneAt: null }, orderBy: { dueOn: "asc" }, take: 1 } } });
    if (!before) throw notFound("That lead");
    if (before.mergedIntoId) throw new AppError("This lead was merged into another one. Edit that lead instead.", "CONFLICT");
    const data = await leadData(tx, input, userId);
    const duplicate = (await findDuplicateLeads(tx, data, id)).find((item) => item.strong);
    const contactChanged = data.phoneKey !== before.phoneKey || data.whatsappKey !== before.whatsappKey || data.email !== before.email;
    if (duplicate && contactChanged && !input.confirmed) {
      throw new AppError(`${duplicate.clientName} (${code("lead", duplicate.number)}) has the ${duplicate.reason.toLowerCase()}. Save anyway?`, "CONFIRM");
    }
    const difference = changes(before, data);
    await tx.lead.update({ where: { id }, data });
    if (data.status !== before.status) {
      await tx.leadActivity.create({ data: { leadId: id, type: "STATUS", body: `${LEAD_STATUS[before.status]} → ${LEAD_STATUS[data.status]}`, userId } });
    }
    const open = before.followUps[0];
    if (input.followUpDate && (!open || toDay(open.dueOn) !== input.followUpDate)) {
      if (open) await tx.followUp.update({ where: { id: open.id }, data: { dueOn: fromDay(input.followUpDate) } });
      else await tx.followUp.create({ data: { leadId: id, dueOn: fromDay(input.followUpDate), partnerId: input.assignedPartnerId } });
    }
    if (difference) {
      await audit(tx, { userId, action: "lead.updated", entity: "Lead", entityId: id, summary: `Updated lead ${code("lead", before.number)} ${data.clientName}`, ...difference });
    }
    return { id };
  });
}

export async function setLeadStatus(input: { id: string; status: Lead["status"]; reason: string | null }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id: input.id } });
    if (!lead) throw notFound("That lead");
    if (lead.status === input.status) return;
    await tx.lead.update({ where: { id: lead.id }, data: { status: input.status, statusReason: input.reason } });
    await tx.leadActivity.create({
      data: { leadId: lead.id, type: "STATUS", body: `${LEAD_STATUS[lead.status]} → ${LEAD_STATUS[input.status]}${input.reason ? `: ${input.reason}` : ""}`, userId },
    });
    await audit(tx, {
      userId,
      action: "lead.status",
      entity: "Lead",
      entityId: lead.id,
      summary: `Moved ${code("lead", lead.number)} ${lead.clientName} to ${LEAD_STATUS[input.status]}`,
      before: { status: lead.status },
      after: { status: input.status, reason: input.reason },
    });
  });
}

/** Moves everything on the duplicate to the lead being kept and fills the gaps in its details. */
export async function mergeLeads(input: { keepId: string; mergeId: string }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const keep = await tx.lead.findUnique({ where: { id: input.keepId }, include: { project: { select: { id: true } } } });
    const duplicate = await tx.lead.findUnique({ where: { id: input.mergeId }, include: { project: { select: { id: true } } } });
    if (!keep || !duplicate) throw notFound("One of those leads");
    if (keep.mergedIntoId || duplicate.mergedIntoId) throw new AppError("One of these leads was already merged.", "CONFLICT");
    if (duplicate.project) {
      throw new AppError(
        keep.project ? "Both leads already have projects, so they cannot be merged." : `${code("lead", duplicate.number)} already has a project. Keep that lead and merge the other one into it.`,
        "CONFLICT",
      );
    }
    const fill: Prisma.LeadUncheckedUpdateInput = {};
    const fields = ["phone", "phoneKey", "whatsapp", "whatsappKey", "email", "collegeId", "departmentId", "course", "academicYear", "category", "projectType", "projectTitle", "ideaStage", "neededBy", "budgetPaise", "quotedPaise", "assignedPartnerId", "clientId"] as const;
    for (const field of fields) {
      if (keep[field] === null && duplicate[field] !== null) {
        if (field === "departmentId" && (keep.collegeId ?? duplicate.collegeId) !== duplicate.collegeId) continue;
        (fill as Record<string, unknown>)[field] = duplicate[field];
      }
    }
    if (keep.referralSource === "UNKNOWN" && duplicate.referralSource !== "UNKNOWN") {
      fill.referralSource = duplicate.referralSource;
      fill.referralId = duplicate.referralId;
    }
    const join = (a: string | null, b: string | null) => (a && b && a !== b ? `${a}\n\nFrom ${code("lead", duplicate.number)}:\n${b}` : (a ?? b));
    fill.requirements = join(keep.requirements, duplicate.requirements);
    fill.notes = join(keep.notes, duplicate.notes);
    if (duplicate.enquiryDate < keep.enquiryDate) fill.enquiryDate = duplicate.enquiryDate;
    await tx.lead.update({ where: { id: keep.id }, data: fill });
    const move = { where: { leadId: duplicate.id }, data: { leadId: keep.id } };
    await tx.leadActivity.updateMany(move);
    await tx.followUp.updateMany(move);
    await tx.document.updateMany(move);
    await tx.whatsAppConversation.updateMany(move);
    await tx.lead.update({ where: { id: duplicate.id }, data: { mergedIntoId: keep.id, archivedAt: new Date() } });
    await tx.leadActivity.create({ data: { leadId: keep.id, type: "SYSTEM", body: `Merged ${code("lead", duplicate.number)} ${duplicate.clientName} into this lead`, userId } });
    await audit(tx, {
      userId,
      action: "lead.merged",
      entity: "Lead",
      entityId: keep.id,
      summary: `Merged ${code("lead", duplicate.number)} into ${code("lead", keep.number)} ${keep.clientName}`,
      before: duplicate,
      after: fill,
    });
  });
}

/** Removes an enquiry for good, with its notes and follow-ups. Files stay in Documents and its WhatsApp chats go back to the inbox. */
export async function deleteLead(id: string, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const found = await tx.lead.findUnique({ where: { id }, include: { project: { select: { number: true } } } });
    if (!found) throw notFound("That enquiry");
    const { project, ...lead } = found;
    if (project) throw new AppError(`This enquiry became ${code("project", project.number)}, so it cannot be deleted.`, "CONFLICT");
    // Duplicates merged into it are only reachable through it, so they go too, the last ones first.
    const ids = [id];
    for (const parent of ids) {
      const merged = await tx.lead.findMany({ where: { mergedIntoId: parent }, select: { id: true } });
      ids.push(...merged.map((row) => row.id));
    }
    await tx.whatsAppConversation.updateMany({ where: { leadId: { in: ids } }, data: { leadId: null, reviewStatus: "PENDING" } });
    await tx.notification.deleteMany({ where: { href: { in: ids.map((item) => `/enquiries/${item}`) } } });
    for (const item of ids.reverse()) await tx.lead.delete({ where: { id: item } });
    await audit(tx, { userId, action: "lead.deleted", entity: "Lead", entityId: id, summary: `Deleted enquiry ${code("lead", lead.number)} from ${lead.clientName}`, before: lead });
  });
}

export async function addFollowUp(input: { leadId: string; dueOn: string; note: string | null; partnerId: string | null }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id: input.leadId }, select: { id: true, number: true, assignedPartnerId: true } });
    if (!lead) throw notFound("That lead");
    await tx.followUp.create({ data: { leadId: lead.id, dueOn: fromDay(input.dueOn), note: input.note, partnerId: input.partnerId ?? lead.assignedPartnerId } });
    await tx.leadActivity.create({ data: { leadId: lead.id, type: "SYSTEM", body: `Follow-up set for ${formatDay(input.dueOn)}${input.note ? `: ${input.note}` : ""}`, userId } });
  });
}

export async function completeFollowUp(input: { id: string; outcome: string | null }, userId: string): Promise<void> {
  await transaction(async (tx) => {
    const followUp = await tx.followUp.findUnique({ where: { id: input.id } });
    if (!followUp) throw notFound("That follow-up");
    if (followUp.doneAt) return;
    await tx.followUp.update({ where: { id: followUp.id }, data: { doneAt: new Date(), outcome: input.outcome } });
    await tx.leadActivity.create({ data: { leadId: followUp.leadId, type: "NOTE", body: `Follow-up done${input.outcome ? `: ${input.outcome}` : ""}`, userId } });
  });
}

// ---------------------------------------------------------------- Referral people

export async function saveReferral(id: string | null, input: ReferralInput, userId: string): Promise<string> {
  return transaction(async (tx) => {
    const rule = readRule(input, false);
    const key = phoneKey(input.phone);
    if (key) {
      const twin = await tx.referral.findFirst({ where: { phoneKey: key, ...(id ? { id: { not: id } } : {}) }, select: { name: true } });
      if (twin) throw new AppError(`${twin.name} already uses this phone number.`, "CONFLICT", { phone: "Already used by another referral person" });
    }
    const collegeId = await resolveCollege(tx, input.college, userId);
    const data = { name: input.name, phone: input.phone, phoneKey: key, email: input.email, collegeId, type: input.type, status: input.status, notes: input.notes };
    const before = id ? await tx.referral.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("That referral person");
    const referral = id ? await tx.referral.update({ where: { id }, data }) : await tx.referral.create({ data });
    const current = id ? await currentRule(tx, referral.id) : null;
    const ruleChanged = !current || current.type !== rule.type || current.rateBps !== rule.rateBps || current.fixedPaise !== rule.fixedPaise || current.basis !== rule.basis;
    if (ruleChanged) {
      const now = new Date();
      if (current) await tx.referralCommissionRule.update({ where: { id: current.id }, data: { endsAt: now } });
      await tx.referralCommissionRule.create({ data: { referralId: referral.id, ...rule, startsAt: now } });
      if (current) {
        await audit(tx, {
          userId,
          action: "referral.rate_changed",
          entity: "Referral",
          entityId: referral.id,
          summary: `Changed ${referral.name}'s commission from ${describeRule(current)} to ${describeRule(rule)} for future projects`,
          before: { rule: describeRule(current) },
          after: { rule: describeRule(rule) },
        });
      }
    }
    await audit(tx, {
      userId,
      action: id ? "referral.updated" : "referral.created",
      entity: "Referral",
      entityId: referral.id,
      summary: `${id ? "Updated" : "Added"} referral person ${referral.name}`,
      ...(before ? (changes(before, data) ?? {}) : { after: { ...data, rule: describeRule(rule) } }),
    });
    return referral.id;
  });
}
