import "server-only";
import type { ProjectCategory, ProjectType } from "@/generated/prisma/client";
import { fromDay, todayDate } from "@/lib/dates";
import { code, IDEA_STAGE } from "@/lib/labels";
import { COLLEGE_TYPES, INTERESTS, type ClientFormInput } from "@/lib/schemas/client-form";
import { phoneKey, truncate } from "@/lib/text";
import { audit } from "../audit";
import { db, transaction } from "../db";
import { checkClientUpload } from "../documents/service";
import { AppError } from "../errors";
import { notifyPartners } from "../notifications/notify";
import { enforce } from "../rate-limit";
import { seeAbstract } from "./client-abstract";
import { findClientMatches, resolveCollege, resolveDepartment } from "./service";

const HOUR = 3600;
/** A whole class can share one college connection, so the limit per connection is generous. The daily one protects the storage. */
export async function limitClientForm(kind: "file" | "send", ip: string): Promise<void> {
  await enforce(`client-form:${kind}:${ip}`, 40, HOUR, "Too many forms were sent from this connection.");
  await enforce(`client-form:${kind}:all`, 200, 24 * HOUR, "The form cannot take more entries right now. Please message us on WhatsApp.");
}

/**
 * The college names anyone can see and choose from on the form. A name that only a client typed stays out
 * until a partner has used, added or edited that college, so a stranger cannot put words on a public page.
 */
export async function listedColleges(): Promise<string[]> {
  const byPartners = await db.activityLog.findMany({ where: { entity: "College", userId: { not: null } }, distinct: ["entityId"], select: { entityId: true } });
  const colleges = await db.college.findMany({
    where: {
      archivedAt: null,
      OR: [{ id: { in: byPartners.map((entry) => entry.entityId) } }, { projects: { some: {} } }, { clients: { some: {} } }, { leads: { some: { referralSource: { not: "CLIENT_FORM" } } } }],
    },
    orderBy: { name: "asc" },
    select: { name: true },
  });
  return colleges.map((college) => college.name);
}

const COURSE: Partial<Record<ProjectType, string>> = { BCA: "BCA", BTECH: "BTech", MCA: "MCA" };

/** One clear category when everything they picked agrees, otherwise left for a partner to decide. */
function categoryOf(interests: ClientFormInput["interests"]): ProjectCategory | null {
  const found = new Set<ProjectCategory>(interests.map((item) => INTERESTS[item].category));
  return found.size === 1 ? [...found][0]! : null;
}

/** Saves a filled-in client form as a new enquiry. Returns the file to read next, if this entry brought one. */
export async function submitClientForm(input: ClientFormInput): Promise<{ leadId: string; documentId: string } | null> {
  const saved = () => db.lead.findUnique({ where: { formKey: input.key }, select: { id: true } });
  if (await saved()) return null;
  const file =
    input.idea === "HAS_ABSTRACT" && input.documentId
      ? await checkClientUpload(input.documentId).catch((error: unknown) => {
          throw error instanceof AppError ? new AppError("Check the highlighted fields.", "INVALID", { file: error.message }) : error;
        })
      : null;

  const student = COLLEGE_TYPES.includes(input.projectType);
  const interests = input.idea === "NEEDS_IDEA" ? input.interests : [];
  const requirements = [
    input.idea === "NEEDS_IDEA" ? `No idea yet.${interests.length ? ` Interested in: ${interests.map((item) => INTERESTS[item].label).join(", ")}.` : ""}` : null,
    input.details,
    file && !input.details ? seeAbstract(file.document.originalName) : null,
  ];
  const notes = [student && input.team ? `Team:\n${input.team}` : null, input.heardFrom ? `Heard about us from: ${input.heardFrom}` : null];
  const join = (parts: (string | null)[]) => parts.filter(Boolean).join("\n\n") || null;

  const save = () =>
    transaction(async (tx) => {
      const collegeId = student && input.college ? await resolveCollege(tx, { name: input.college }, null) : null;
      const departmentId = collegeId && input.department ? await resolveDepartment(tx, collegeId, { name: input.department }) : null;
      const data = {
        formKey: input.key,
        clientName: input.name,
        phone: input.phone,
        phoneKey: phoneKey(input.phone),
        whatsapp: input.whatsapp,
        whatsappKey: phoneKey(input.whatsapp),
        email: input.email,
        collegeId,
        departmentId,
        course: student ? (COURSE[input.projectType] ?? input.course) : null,
        academicYear: student ? input.academicYear : null,
        category: categoryOf(interests),
        projectType: input.projectType,
        projectTitle: input.idea === "NEEDS_IDEA" ? null : input.title,
        requirements: join(requirements),
        ideaStage: input.idea,
        neededBy: input.neededBy ? fromDay(input.neededBy) : null,
        referralSource: "CLIENT_FORM" as const,
        enquiryDate: todayDate(),
        notes: join(notes),
        clientId: (await findClientMatches(tx, input))[0]?.id ?? null,
      };
      const lead = await tx.lead.create({ data });
      if (file) await tx.document.update({ where: { id: file.document.id }, data: { status: "READY", checksum: file.checksum, leadId: lead.id, clientId: data.clientId } });
      await tx.leadActivity.create({ data: { leadId: lead.id, type: "SYSTEM", body: `Filled in the client form${file ? ` and sent ${file.document.originalName}` : ""}` } });
      await audit(tx, { userId: null, action: "lead.created", entity: "Lead", entityId: lead.id, summary: `${lead.clientName} filled in the client form (${code("lead", lead.number)})`, after: { ...data, formKey: undefined, file: file?.document.originalName } });
      await notifyPartners(tx, {
        type: "NEW_LEAD",
        title: `New enquiry from the form: ${lead.clientName}`,
        body: truncate([IDEA_STAGE[input.idea], input.college].filter(Boolean).join(", "), 120),
        href: `/enquiries/${lead.id}`,
        dedupeKey: `lead:${lead.id}`,
      });
      return file ? { leadId: lead.id, documentId: file.document.id } : null;
    });
  try {
    return await save();
  } catch (error) {
    // Another form was saved at the same moment: this very one sent twice, or a classmate's with the same new college.
    if ((error as { code?: string }).code !== "P2002") throw error;
    return (await saved()) ? null : save();
  }
}
