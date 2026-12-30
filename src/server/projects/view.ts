import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dateFilter, fromDay, resolveRange, toDay, today } from "@/lib/dates";
import { CLOSED_PROJECT_STATUSES, code, HARDWARE_CATEGORIES, parseCode, PRIORITY, PROJECT_CATEGORY, PROJECT_STATUS, PROJECT_TYPE } from "@/lib/labels";
import { toRupeeInput } from "@/lib/money";
import { contains, oneOf, type Search } from "../list";
import { defaultShares, type ProfitRules } from "../settings";

/** Filters for the project list and board. `due` finds overdue, urgent and unscheduled work. */
export function projectWhere(params: Search, warnDays: number): Prisma.ProjectWhereInput {
  const q = params.q?.trim().slice(0, 80);
  const number = q ? parseCode("project", q) : null;
  const status = oneOf(params.status, PROJECT_STATUS);
  const category = oneOf(params.category, PROJECT_CATEGORY);
  const type = oneOf(params.type, PROJECT_TYPE);
  const priority = oneOf(params.priority, PRIORITY);
  const range = params.range ? resolveRange(params, "all") : null;
  const now = today();
  const open = { status: { notIn: [...CLOSED_PROJECT_STATUSES] } };
  const and: Prisma.ProjectWhereInput[] = [];
  if (params.status === "OPEN") and.push(open);
  if (params.due === "overdue") and.push(open, { deadline: { lt: fromDay(now) } });
  if (params.due === "soon") and.push(open, { deadline: { gte: fromDay(now), lte: fromDay(addDays(now, warnDays)) } });
  if (params.due === "none") and.push(open, { deadline: null });
  return {
    archivedAt: params.archived === "yes" ? { not: null } : null,
    AND: and,
    ...(status ? { status } : {}),
    ...(category ? { category } : {}),
    ...(type ? { projectType: type } : {}),
    ...(priority ? { priority } : {}),
    ...(params.college ? { collegeId: params.college } : {}),
    ...(params.referral ? { referralId: params.referral } : {}),
    ...(params.partner ? { allocations: { some: { partnerId: params.partner, assigned: true } } } : {}),
    ...(range ? { confirmedOn: dateFilter(range) } : {}),
    ...(q ? { OR: [{ name: contains(q) }, { client: { name: contains(q) } }, { college: { name: contains(q) } }, ...(number ? [{ number }] : [])] } : {}),
  };
}

type LeadRecord = Prisma.LeadGetPayload<object>;

/** Everything an enquiry already says, as the starting values of its project. */
export function leadProjectDefaults(lead: LeadRecord, rules: ProfitRules, partnerIds: string[]) {
  const base = projectDefaults(rules, partnerIds);
  return {
    ...base,
    leadId: lead.id,
    name: lead.projectTitle ?? "",
    client: lead.clientId ?? `new:${lead.clientName}`,
    clientPhone: lead.phone ?? lead.whatsapp ?? "",
    description: lead.requirements ?? "",
    category: lead.category ?? base.category,
    projectType: lead.projectType ?? base.projectType,
    college: lead.collegeId ?? "",
    department: lead.departmentId ?? "",
    course: lead.course ?? "",
    academicYear: lead.academicYear ?? "",
    deadline: lead.neededBy ? toDay(lead.neededBy) : "",
    quoted: toRupeeInput(lead.quotedPaise),
    agreed: toRupeeInput(lead.quotedPaise),
    referralSource: lead.referralSource,
    referralId: lead.referralId ?? "",
    notes: lead.notes ?? "",
    assignedPartnerIds: lead.assignedPartnerId ? [lead.assignedPartnerId] : base.assignedPartnerIds,
    share1: lead.category && HARDWARE_CATEGORIES.includes(lead.category) ? String(rules.hardwareShareBps / 100) : base.share1,
  };
}

/** The part of an enquiry that the short convert form shows. */
export function convertDefaults(lead: LeadRecord & { client: { name: string } | null }) {
  return {
    id: lead.id,
    code: code("lead", lead.number),
    clientName: lead.clientName,
    name: lead.projectTitle ?? "",
    client: lead.clientId ?? `new:${lead.clientName}`,
    clientLabel: lead.client?.name ?? lead.clientName,
    category: lead.category ?? "SOFTWARE",
    projectType: lead.projectType ?? "OTHER",
    agreed: toRupeeInput(lead.quotedPaise),
    deadline: lead.neededBy ? toDay(lead.neededBy) : "",
  };
}
export type ConvertLead = ReturnType<typeof convertDefaults>;

type ProjectRecord = Prisma.ProjectGetPayload<{ include: { allocations: { include: { partner: true } } } }>;

export function projectDefaults(rules: ProfitRules, partnerIds: string[], project?: ProjectRecord | null) {
  const own = project?.allocations.find((row) => row.partner.position === 1);
  const shares = defaultShares(rules, project?.category ?? "SOFTWARE");
  const percent = (bps: number) => String(bps / 100);
  return {
    ...(project ? { id: project.id, clientId: project.clientId } : { client: "", clientPhone: "", leadId: "", abstractId: "", commissionMode: "DEFAULT", commissionType: "PERCENTAGE", rate: "", fixed: "", basis: "AGREED_AMOUNT", customBasis: "" }),
    name: project?.name ?? "",
    description: project?.description ?? "",
    category: project?.category ?? "SOFTWARE",
    projectType: project?.projectType ?? "OTHER",
    college: project?.collegeId ?? "",
    department: project?.departmentId ?? "",
    course: project?.course ?? "",
    academicYear: project?.academicYear ?? "",
    quoted: toRupeeInput(project?.quotedPaise),
    agreed: toRupeeInput(project?.agreedPaise),
    referralSource: project?.referralSource ?? "UNKNOWN",
    referralId: project?.referralId ?? "",
    confirmedOn: project ? toDay(project.confirmedOn) : today(),
    startDate: project?.startDate ? toDay(project.startDate) : "",
    deadline: project?.deadline ? toDay(project.deadline) : "",
    presentationDate: project?.presentationDate ? toDay(project.presentationDate) : "",
    status: project?.status ?? "CONFIRMED",
    priority: project?.priority ?? "MEDIUM",
    assignedPartnerIds: project ? project.allocations.filter((row) => row.assigned).map((row) => row.partnerId) : partnerIds,
    share1: percent(own?.shareBps ?? shares.shareBps),
    hardwareCostRule: project?.hardwareCostRule ?? shares.hardwareCostRule,
    hardwareShare1: percent(own?.hardwareBps ?? shares.hardwareBps),
    githubUrl: project?.githubUrl ?? "",
    demoUrl: project?.demoUrl ?? "",
    notes: project?.notes ?? "",
  };
}
