import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { dateFilter, resolveRange, toDay, today } from "@/lib/dates";
import { LEAD_STATUS, OPEN_LEAD_STATUSES, parseCode, PROJECT_CATEGORY, REFERRAL_SOURCE, type Option } from "@/lib/labels";
import { toRupeeInput } from "@/lib/money";
import { phoneDigits } from "@/lib/text";
import { db } from "../db";
import { contains, oneOf, type Search } from "../list";

export async function partnerOptions(): Promise<Option[]> {
  const partners = await db.partner.findMany({ orderBy: { position: "asc" } });
  return partners.map((partner) => ({ value: partner.id, label: partner.name }));
}

/** Filters for the enquiry list, board and exports. */
export function leadWhere(params: Search): Prisma.LeadWhereInput {
  const q = params.q?.trim().slice(0, 80);
  const digits = phoneDigits(q);
  const number = q ? parseCode("lead", q) : null;
  const status = oneOf(params.status, LEAD_STATUS);
  const category = oneOf(params.category, PROJECT_CATEGORY);
  const source = oneOf(params.source, REFERRAL_SOURCE);
  const range = params.range ? resolveRange(params, "all") : null;
  return {
    mergedIntoId: null,
    archivedAt: params.archived === "yes" ? { not: null } : null,
    ...(status ? { status } : params.status === "OPEN" ? { status: { in: [...OPEN_LEAD_STATUSES] } } : {}),
    ...(category ? { category } : {}),
    ...(source ? { referralSource: source } : {}),
    ...(params.college ? { collegeId: params.college } : {}),
    ...(params.referral ? { referralId: params.referral } : {}),
    ...(params.partner ? { assignedPartnerId: params.partner } : {}),
    ...(range ? { enquiryDate: dateFilter(range) } : {}),
    ...(params.due === "yes" ? { followUps: { some: { doneAt: null, dueOn: { lte: new Date(`${today()}T00:00:00.000Z`) } } } } : {}),
    ...(q
      ? {
          OR: [
            { clientName: contains(q) },
            { email: contains(q) },
            { projectTitle: contains(q) },
            { requirements: contains(q) },
            { college: { name: contains(q) } },
            ...(digits.length >= 4 ? [{ phoneKey: { contains: digits } }, { whatsappKey: { contains: digits } }] : []),
            ...(number ? [{ number }] : []),
          ],
        }
      : {}),
  };
}

type LeadRecord = Prisma.LeadGetPayload<object>;

export function leadDefaults(lead?: LeadRecord | null) {
  return {
    clientName: lead?.clientName ?? "",
    phone: lead?.phone ?? "",
    whatsapp: lead?.whatsapp ?? "",
    email: lead?.email ?? "",
    college: lead?.collegeId ?? "",
    department: lead?.departmentId ?? "",
    course: lead?.course ?? "",
    academicYear: lead?.academicYear ?? "",
    category: lead?.category ?? "",
    projectType: lead?.projectType ?? "",
    projectTitle: lead?.projectTitle ?? "",
    requirements: lead?.requirements ?? "",
    ideaStage: lead?.ideaStage ?? "",
    neededBy: lead?.neededBy ? toDay(lead.neededBy) : "",
    budget: toRupeeInput(lead?.budgetPaise),
    quoted: toRupeeInput(lead?.quotedPaise),
    referralSource: lead?.referralSource ?? "UNKNOWN",
    referralId: lead?.referralId ?? "",
    clientId: lead?.clientId ?? "",
    abstractId: "",
    enquiryDate: lead ? toDay(lead.enquiryDate) : today(),
    assignedPartnerId: lead?.assignedPartnerId ?? "",
    followUpDate: "",
    notes: lead?.notes ?? "",
    status: lead?.status ?? "NEW",
  };
}
