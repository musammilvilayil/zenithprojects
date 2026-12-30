import "server-only";
import type { Document } from "@/generated/prisma/client";
import { ABSTRACT_EXTENSIONS, CLIENT_FILE_EXTENSIONS, CLIENT_FILE_MAX_BYTES, extensionOf, FILE_TYPES, matchesType } from "@/lib/files";
import type { UploadInput } from "@/lib/schemas/documents";
import { formatBytes } from "@/lib/text";
import { audit } from "../audit";
import { randomToken, sha256 } from "../crypto";
import { db } from "../db";
import { env } from "../env";
import { AppError, logError, notFound } from "../errors";
import { currentStorage, newKey, storageFor, type UploadTarget } from "./storage";

/** Step 1: checks the request and reserves a place. The record stays PENDING until the file has been checked. */
export async function startUpload(input: UploadInput, userId: string): Promise<{ id: string; upload: UploadTarget }> {
  const extension = extensionOf(input.name);
  if (!extension) throw new AppError("This file type is not allowed. Use PDF, Word, PowerPoint, Excel, text, image or ZIP files.", "INVALID");
  if (input.purpose === "abstract" && !ABSTRACT_EXTENSIONS.includes(extension)) throw new AppError("Upload the abstract as a PDF, DOCX or TXT file.", "INVALID");
  if (input.size > env.uploadMaxBytes) throw new AppError(`This file is ${formatBytes(input.size)}. The limit is ${formatBytes(env.uploadMaxBytes)}.`, "INVALID");
  const links = await resolveLinks(input);
  const storage = currentStorage();
  const mimeType = FILE_TYPES[extension];
  const document = await db.document.create({
    data: {
      name: input.name.replace(/\.[^.]+$/, ""),
      originalName: input.name,
      category: input.purpose === "abstract" ? "ABSTRACT" : input.expenseId ? "RECEIPT" : input.category,
      mimeType,
      sizeBytes: input.size,
      storageDriver: storage.name,
      storageKey: newKey(extension),
      ...links,
      uploadedById: userId,
    },
  });
  return { id: document.id, upload: await storage.uploadTarget(document.id, document.storageKey, mimeType) };
}

/**
 * Step 1 for the client form, where nobody is signed in. The record's id is long and random:
 * knowing it is what allows sending the file and adding it to the form.
 */
export async function startClientUpload(input: { name: string; size: number }): Promise<{ id: string; upload: UploadTarget }> {
  const extension = extensionOf(input.name);
  if (!extension || !CLIENT_FILE_EXTENSIONS.includes(extension)) throw new AppError("Choose a PDF, Word, PowerPoint or text file, or a photo.", "INVALID");
  if (input.size > CLIENT_FILE_MAX_BYTES) throw new AppError(`This file is ${formatBytes(input.size)}. The limit is ${CLIENT_FILE_MAX_BYTES / 1024 / 1024} MB.`, "INVALID");
  const storage = currentStorage();
  const mimeType = FILE_TYPES[extension];
  const { id, storageKey } = await db.document.create({
    data: { id: randomToken(24), name: input.name.replace(/\.[^.]+$/, ""), originalName: input.name, category: "ABSTRACT", mimeType, sizeBytes: input.size, storageDriver: storage.name, storageKey: newKey(extension), uploadedById: null },
  });
  return { id, upload: await storage.uploadTarget(id, storageKey, mimeType, "/api/client-form/files") };
}

/** The file a client just sent, once its content has been checked. It is marked as ready when the form is saved. */
export async function checkClientUpload(id: string): Promise<{ document: Document; checksum: string }> {
  const document = await db.document.findUnique({ where: { id } });
  if (!document || document.uploadedById || document.status !== "PENDING") throw new AppError("The file did not arrive. Choose it again.", "INVALID");
  try {
    return { document, checksum: await checkFile(document) };
  } catch (error) {
    throw error instanceof AppError && error.code === "NOT_FOUND" ? new AppError("The file did not arrive. Choose it again.", "INVALID") : error;
  }
}

/** A file on a project also belongs to that project's client. */
async function resolveLinks(input: Pick<UploadInput, "projectId" | "clientId" | "leadId" | "expenseId">) {
  const expense = input.expenseId ? await db.expense.findUnique({ where: { id: input.expenseId }, select: { projectId: true } }) : null;
  if (input.expenseId && !expense) throw notFound("That expense");
  const projectId = input.projectId ?? expense?.projectId ?? null;
  const project = projectId ? await db.project.findUnique({ where: { id: projectId }, select: { clientId: true } }) : null;
  if (projectId && !project) throw notFound("That project");
  const lead = input.leadId ? await db.lead.findUnique({ where: { id: input.leadId }, select: { clientId: true } }) : null;
  if (input.leadId && !lead) throw notFound("That lead");
  return { projectId, clientId: input.clientId ?? project?.clientId ?? lead?.clientId ?? null, leadId: input.leadId, expenseId: input.expenseId };
}

async function pending(id: string, userId: string | null): Promise<Document> {
  const document = await db.document.findUnique({ where: { id } });
  if (!document || document.uploadedById !== userId) throw notFound("That upload");
  return document;
}

/** Step 2 for local storage. With Supabase the browser uploads straight to the bucket. No user means a file from the client form. */
export async function receiveFile(id: string, body: ReadableStream<Uint8Array> | null, userId: string | null): Promise<void> {
  const document = await pending(id, userId);
  if (document.status !== "PENDING") throw new AppError("This file was already uploaded.", "CONFLICT");
  if (document.storageDriver !== "local") throw new AppError("This upload goes to cloud storage.", "INVALID");
  if (!body) throw new AppError("The file is empty.", "INVALID");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > document.sizeBytes || size > env.uploadMaxBytes) throw new AppError("The file is larger than expected.", "INVALID");
    chunks.push(chunk);
  }
  await storageFor("local").write(document.storageKey, new Uint8Array(Buffer.concat(chunks)), document.mimeType);
}

/** Reads the stored file back and checks that it is what it claims to be. Returns its checksum, or removes it. */
async function checkFile(document: Document): Promise<string> {
  const storage = storageFor(document.storageDriver);
  const bytes = await storage.read(document.storageKey);
  const extension = extensionOf(document.originalName);
  if (!extension || bytes.byteLength !== document.sizeBytes || bytes.byteLength > env.uploadMaxBytes || !matchesType(extension, bytes)) {
    await storage.remove(document.storageKey);
    await db.document.delete({ where: { id: document.id } });
    throw new AppError(`This does not look like a real ${extension?.toUpperCase() ?? ""} file, so it was not kept.`, "INVALID");
  }
  return sha256(bytes);
}

/** Step 3: checks the file and adds it to the documents. */
export async function completeUpload(id: string, userId: string): Promise<Document> {
  const document = await pending(id, userId);
  if (document.status === "READY") return document;
  const ready = await db.document.update({ where: { id }, data: { status: "READY", checksum: await checkFile(document) } });
  await audit(db, { userId, action: "document.uploaded", entity: "Document", entityId: id, projectId: ready.projectId, summary: `Uploaded ${ready.originalName}`, after: { category: ready.category, size: ready.sizeBytes } });
  return ready;
}

export async function readDocument(id: string): Promise<{ document: Document; bytes: Uint8Array }> {
  const document = await db.document.findUnique({ where: { id } });
  if (!document || document.status !== "READY") throw notFound("That document");
  return { document, bytes: await storageFor(document.storageDriver).read(document.storageKey) };
}

export async function deleteDocument(id: string, userId: string): Promise<void> {
  const document = await db.document.findUnique({ where: { id } });
  if (!document) throw notFound("That document");
  if (document.expenseId) throw new AppError("This is the receipt of a recorded expense, so it has to stay. You can archive it instead.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.document.delete({ where: { id } });
    await audit(tx, { userId, action: "document.deleted", entity: "Document", entityId: id, projectId: document.projectId, summary: `Deleted ${document.originalName}`, before: { name: document.name, category: document.category, checksum: document.checksum } });
  });
  // The record is gone either way. A leftover file is harmless and is logged.
  await storageFor(document.storageDriver).remove(document.storageKey).catch((error) => logError("storage.remove", error));
}

/** Uploads that were started but never finished. */
export async function removeAbandonedUploads(): Promise<number> {
  const old = await db.document.findMany({ where: { status: "PENDING", createdAt: { lt: new Date(Date.now() - 24 * 3600_000) } }, take: 200 });
  for (const document of old) {
    await storageFor(document.storageDriver).remove(document.storageKey).catch((error) => logError("storage.remove", error));
    await db.document.delete({ where: { id: document.id } });
  }
  return old.length;
}
