import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { ABSTRACT_EXTENSIONS, extensionOf } from "@/lib/files";
import { code } from "@/lib/labels";
import { nameKey } from "@/lib/text";
import { readForProject, type ProjectFill } from "../abstracts/project-details";
import { audit, changes } from "../audit";
import { db, transaction } from "../db";
import { AppError, logError } from "../errors";
import { resolveDepartment } from "./service";

/** The longest text the enquiry and project forms accept. */
const ROOM = 10_000;
export const seeAbstract = (file: string) => `See the abstract: ${file}`;

/** "TKM College" and "TKM College of Engineering, Kollam" are the same place: every word of the shorter name is in the longer one. */
export function sameCollege(a: string, b: string): boolean {
  const [short, long] = [nameKey(a).split(" "), nameKey(b).split(" ")].sort((left, right) => left.length - right.length);
  return short!.every((word) => long!.includes(word));
}

const add = (text: string | null, more: string | null) => (!more || text?.includes(more) ? text : [text, more].filter(Boolean).join("\n\n").slice(0, ROOM));

/**
 * Reads the abstract a client sent with the form and fills in what their enquiry does not say yet.
 * It runs after the form is saved, so a slow or unreadable file never stops an enquiry. Nothing the client typed is replaced.
 */
export async function fillFromAbstract(leadId: string, documentId: string): Promise<void> {
  try {
    const document = await db.document.findUnique({ where: { id: documentId }, select: { originalName: true } });
    const extension = document && extensionOf(document.originalName);
    if (!extension || !ABSTRACT_EXTENSIONS.includes(extension)) return;
    await fill(leadId, await readForProject(documentId, null));
  } catch (error) {
    if (!(error instanceof AppError)) logError("client-form.abstract", error);
    const reason = error instanceof AppError ? error.message : "This file could not be read.";
    await db.leadActivity.create({ data: { leadId, type: "SYSTEM", body: `The details could not be read from the abstract. ${reason}` } }).catch((failure: unknown) => logError("client-form.abstract", failure));
  }
}

async function fill(leadId: string, { file, values, labels }: ProjectFill): Promise<void> {
  const name = (value: string | null) => (value ? (labels[value] ?? value.replace(/^new:/, "")) : null);
  await transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id: leadId }, include: { college: { select: { name: true } }, project: { select: { id: true } } } });
    if (!lead || lead.project || lead.mergedIntoId) return;
    const college = name(values.college);
    // An abstract borrowed from another college says nothing about this student's own department, course or year.
    const own = !!lead.college && (!college || sameCollege(college, lead.college.name));
    const department = own && !lead.departmentId ? name(values.department) : null;
    const { college: _, project: __, ...before } = lead;
    const data = {
      projectTitle: lead.projectTitle ?? values.name,
      requirements: add(lead.requirements === seeAbstract(file) && values.description ? null : lead.requirements, values.description),
      category: lead.category ?? (values.category as Prisma.LeadUncheckedUpdateInput["category"] as typeof lead.category),
      departmentId: department ? await resolveDepartment(tx, lead.collegeId, { name: department }) : lead.departmentId,
      course: lead.course ?? (own ? values.course : null),
      academicYear: lead.academicYear ?? (own ? values.academicYear : null),
      notes: add(add(lead.notes, values.notes), college && !own ? `College in the abstract: ${college}` : null),
    };
    const difference = changes(before, data);
    if (!difference) return;
    await tx.lead.update({ where: { id: leadId }, data });
    const filled = Object.entries(LABEL).filter(([key]) => key in difference.after).map(([, label]) => label);
    await tx.leadActivity.create({ data: { leadId, type: "SYSTEM", body: `Filled in from ${file}: ${filled.join(", ")}` } });
    await audit(tx, { userId: null, action: "lead.updated", entity: "Lead", entityId: leadId, summary: `Filled in ${code("lead", lead.number)} ${lead.clientName} from ${file}`, ...difference });
  });
}

const LABEL = { projectTitle: "Project title", requirements: "Requirements", category: "Category", departmentId: "Department", course: "Course", academicYear: "Academic year", notes: "Notes" };
