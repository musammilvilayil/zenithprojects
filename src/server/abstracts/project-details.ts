import "server-only";
import { abstractDetails, detailNotes } from "@/lib/abstracts/details";
import { ABSTRACT_EXTENSIONS, extensionOf } from "@/lib/files";
import { nameKey } from "@/lib/text";
import { db } from "../db";
import { AppError, notFound } from "../errors";
import { extractAbstract, type Draft } from "./extract";
import { readExcluded } from "./service";

/** Values for the project and enquiry forms, in the forms' own format. Anything the document does not say is null. */
export interface ProjectFill {
  documentId: string;
  file: string;
  values: Record<"name" | "description" | "category" | "projectType" | "college" | "department" | "course" | "academicYear" | "client" | "student" | "clientPhone" | "email" | "notes", string | null>;
  /** Names of the records that were recognised: { [id]: name }. */
  labels: Record<string, string>;
}

/**
 * Reads an abstract for the project it belongs to. The same reading is kept under Abstracts, so the idea
 * can be reviewed for the library later without uploading the file again.
 */
export async function readForProject(documentId: string, userId: string | null): Promise<ProjectFill> {
  const document = await db.document.findUnique({ where: { id: documentId }, include: { abstractSource: { select: { id: true, status: true } } } });
  if (!document || document.status !== "READY") throw notFound("That document");
  const extension = extensionOf(document.originalName);
  if (!extension || !ABSTRACT_EXTENSIONS.includes(extension)) throw new AppError("Only a PDF, DOCX or TXT file can be read.", "INVALID");
  if (document.category !== "ABSTRACT") await db.document.update({ where: { id: documentId }, data: { category: "ABSTRACT" } });
  // A file that was read before is not read again, so a review that is already done stays done.
  const known = document.abstractSource && ["EXTRACTED", "SAVED"].includes(document.abstractSource.status) ? document.abstractSource.id : null;
  const source = await db.abstractSourceDocument.findUniqueOrThrow({ where: { id: known ?? (await extractAbstract(documentId, userId)) } });
  if (source.status === "FAILED" || !source.draft) throw new AppError(source.error ?? "This file could not be read.", "INVALID");
  const draft = source.draft as unknown as Draft;
  const details = abstractDetails(draft.content, readExcluded(source.excludedDetails).items);

  const labels: Record<string, string> = {};
  const college = details.college ? await db.college.findFirst({ where: { nameKey: { in: [nameKey(details.college), nameKey(details.college.split(",")[0]!)] }, archivedAt: null }, select: { id: true, name: true } }) : null;
  if (college) labels[college.id] = college.name;
  const department = college && details.department ? await db.department.findFirst({ where: { collegeId: college.id, nameKey: nameKey(details.department) }, select: { id: true, name: true } }) : null;
  if (department) labels[department.id] = department.name;
  const pick = (found: { id: string } | null, name: string | null) => found?.id ?? (name ? `new:${name}` : null);
  return {
    documentId,
    file: document.originalName,
    labels,
    values: {
      name: details.name,
      description: details.description,
      category: draft.category,
      projectType: details.projectType,
      college: pick(college, details.college),
      department: pick(department, details.department),
      course: details.course,
      academicYear: details.academicYear,
      client: pick(null, details.students[0] ?? null),
      student: details.students[0] ?? null,
      clientPhone: details.phone,
      email: details.email,
      notes: detailNotes(details),
    },
  };
}
