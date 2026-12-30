import { Document, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { createLead } from "@/actions/crm";
import { createProject, readAbstractForProject } from "@/actions/projects";
import { deleteIdea, extract, generateAbstract, saveIdea, updateGenerated } from "@/actions/abstracts";
import { GET as exportAbstract } from "@/app/api/abstracts/[id]/export/route";
import { GET as download } from "@/app/api/documents/[id]/route";
import { POST as startUpload } from "@/app/api/uploads/route";
import { PUT as sendFile } from "@/app/api/uploads/[id]/route";
import { POST as completeUpload } from "@/app/api/uploads/[id]/complete/route";
import type { GeneratedContent } from "@/lib/abstracts/sections";
import { readText, type Draft } from "@/server/abstracts/extract";
import { readExcluded } from "@/server/abstracts/service";
import { ideaDefaults } from "@/server/abstracts/view";
import { db } from "@/server/db";
import { undrawable } from "../support/pdf";
import { createWorld, fails, leadInput, ok, projectInput, signIn } from "../support/world";

beforeAll(async () => {
  await createWorld();
  await signIn();
});

const SOURCE = `EXAMPLE COLLEGE OF ENGINEERING, KOLLAM
Department of Computer Science and Engineering
Academic Year 2025-2026
PROJECT ABSTRACT
CROP DISEASE DETECTION USING DEEP LEARNING
Submitted by
Anjali Krishnan (ECE21CS045)
Rahul Varma (ECE21CS078)
Guide: Dr. Meera Nair
Abstract
Farmers lose a large part of each harvest to leaf diseases that are noticed too late. This project, developed by Anjali Krishnan, detects common diseases from a phone photo of a leaf.
Problem Statement
Manual inspection is slow, and experts are not available in every village.
Objectives
1. Identify leaf diseases from a photo
2. Suggest a treatment for each disease
Proposed System
A mobile app sends the photo to a server, where a trained network returns the disease and its confidence.
Modules
- Image capture
- Disease detection
- Treatment guide
Technologies Used
Python, TensorFlow, Flutter, PostgreSQL`;
const PRIVATE = [/Anjali/i, /Krishnan/i, /Rahul/i, /Meera/i, /EXAMPLE COLLEGE/i, /ECE21CS/i, /2025-2026/, /Department of/i];

const origin = { origin: "http://localhost:3101", host: "localhost:3101" };
const at = (id: string) => ({ params: Promise.resolve({ id }) });

async function upload(name: string, bytes: Uint8Array, purpose = "abstract", links: object = {}): Promise<Response> {
  const started = await startUpload(new Request("http://localhost:3101/api/uploads", { method: "POST", headers: origin, body: JSON.stringify({ name, size: bytes.byteLength, purpose, ...links }) }));
  if (!started.ok) return started;
  const { id } = (await started.json()) as { id: string };
  const sent = await sendFile(new Request(`http://localhost:3101/api/uploads/${id}`, { method: "PUT", headers: origin, body: bytes as BodyInit }), at(id));
  if (!sent.ok) return sent;
  return completeUpload(new Request(`http://localhost:3101/api/uploads/${id}/complete`, { method: "POST", headers: origin }), at(id));
}

async function asPdf(text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([842, 1190]);
  text.split("\n").forEach((line, index) => page.drawText(line, { x: 40, y: 1140 - index * 22, size: 9, font }));
  return pdf.save();
}
const asDocx = async (text: string) => new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children: text.split("\n").map((line) => new Paragraph(line)) }] })));

async function wordParts(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  return (await Promise.all(zip.file(/\.xml$/).map((file) => file.async("string")))).join("\n");
}

async function read(name: string, bytes: Uint8Array) {
  const finished = await upload(name, bytes);
  expect(finished.status).toBe(200);
  const { id } = (await finished.json()) as { id: string };
  const { sourceId } = ok(await extract({ documentId: id }));
  return db.abstractSourceDocument.findUniqueOrThrow({ where: { id: sourceId } });
}

describe("Workflow F: old abstract to Zenith abstract", () => {
  it.each([
    ["abstract.txt", async () => new TextEncoder().encode(SOURCE)],
    ["abstract.pdf", () => asPdf(SOURCE)],
    ["abstract.docx", () => asDocx(SOURCE)],
  ])("reads the idea out of %s and leaves the college and people behind", async (name, make) => {
    const source = await read(name, await make());
    expect(source.status).toBe("EXTRACTED");
    const { content } = source.draft as unknown as Draft;
    expect(content.title).toMatch(/crop disease detection using deep learning/i);
    expect(content.abstract).toContain("leaf diseases");
    expect(content.problemStatement).toContain("Manual inspection");
    expect(content.objectives).toHaveLength(2);
    expect(content.modules).toEqual(["Image capture", "Disease detection", "Treatment guide"]);
    expect(content.technologies).toEqual(expect.arrayContaining(["Python", "TensorFlow", "Flutter", "PostgreSQL"]));
    // Not in the file, so it is left empty rather than made up.
    expect(content.methodology).toBeNull();
    expect(content.references).toEqual([]);
    for (const pattern of PRIVATE) expect(JSON.stringify(content)).not.toMatch(pattern);
    const kinds = readExcluded(source.excludedDetails).items.map((item) => item.kind);
    expect(kinds).toEqual(expect.arrayContaining(["college", "guide", "academic year"]));
  });

  it("saves the idea, warns about a repeat, and exports clean PDF and Word files", async () => {
    const [source, repeat] = await db.abstractSourceDocument.findMany({ orderBy: { createdAt: "asc" }, take: 2 });
    const draft = source!.draft as unknown as Draft;
    const values = (sourceId: string) => ideaDefaults(draft.content, { category: draft.category, status: "APPROVED", tags: ["agriculture"], sourceId }) as unknown as Parameters<typeof saveIdea>[0];
    const idea = ok(await saveIdea(values(source!.id)));
    expect((await db.abstractSourceDocument.findUniqueOrThrow({ where: { id: source!.id } })).status).toBe("SAVED");
    expect(fails(await saveIdea(values(repeat!.id))).code).toBe("CONFIRM");

    const template = await db.abstractTemplate.findFirstOrThrow({ where: { isDefault: true } });
    const made = ok(await generateAbstract({ ideaId: idea.id, templateId: template.id, mode: "ORIGINAL", projectId: "" }));
    const item = await db.generatedAbstract.findUniqueOrThrow({ where: { id: made.id } });
    expect((item.content as unknown as GeneratedContent).sections.map((section) => section.heading)).toEqual(["Abstract", "Problem Statement", "Objectives", "Proposed System", "Modules", "Technology Stack", "Conclusion"]);

    for (const format of ["pdf", "docx"] as const) {
      const response = await exportAbstract(new Request(`http://localhost:3101/api/abstracts/${made.id}/export?format=${format}`), at(made.id));
      expect(response.status).toBe(200);
      const bytes = new Uint8Array(await response.arrayBuffer());
      // A Word header is a separate part of the file, which the text reader leaves out.
      const text = (await readText(`out.${format}`, bytes)) + (format === "docx" ? await wordParts(bytes) : "");
      expect(text).toMatch(/Zenith Softworks/i);
      expect(text).toMatch(/Disease detection/);
      expect(text).toMatch(/Manual inspection is slow/);
      expect(text).toMatch(/confidence/);
      for (const pattern of PRIVATE) expect(text).not.toMatch(pattern);
      expect(text).not.toMatch(/Un-named/);
      if (format === "pdf") expect(await undrawable(bytes, `${SOURCE}₹0123456789–“”é`)).toEqual([]);
    }

    // The rewrite needs a provider, and says so rather than returning the same text.
    expect(fails(await generateAbstract({ ideaId: idea.id, templateId: template.id, mode: "IMPROVED", projectId: "" })).code).toBe("NOT_CONFIGURED");
    expect(fails(await deleteIdea({ id: idea.id })).code).toBe("CONFLICT");
    // The source stays exactly as it was read.
    expect((await db.abstractSourceDocument.findUniqueOrThrow({ where: { id: source!.id } })).extractedText).toContain("Anjali Krishnan");
  });

  it("stops the export when a private detail is typed back in", async () => {
    const item = await db.generatedAbstract.findFirstOrThrow();
    const { sections } = item.content as unknown as GeneratedContent;
    ok(await updateGenerated({ id: item.id, title: item.title, status: "DRAFT", projectId: "", sections: sections.map((section, index) => ({ ...section, items: section.items.join("\n"), body: index === 0 ? "Made by Anjali Krishnan at Example College of Engineering." : section.body })) }));
    const url = `http://localhost:3101/api/abstracts/${item.id}/export?format=pdf`;
    const blocked = await exportAbstract(new Request(url), at(item.id));
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as { error: string }).error).toContain("Anjali Krishnan");
    expect((await exportAbstract(new Request(`${url}&allow=1`), at(item.id))).status).toBe(200);
  });

  it("reports a file with no readable text", async () => {
    const source = await read("scan.pdf", await asPdf(""));
    expect(source).toMatchObject({ status: "FAILED" });
    expect(source.error).toContain("scanned");
  });
});

describe("Uploads", () => {
  it("checks the type, the content and the size on the server", async () => {
    expect((await upload("run.exe", new Uint8Array([77, 90, 1]), "document")).status).toBe(400);
    expect((await upload("photo.png", new TextEncoder().encode("not an image"), "document")).status).toBe(400);
    expect((await upload("sheet.xlsx", new Uint8Array([80, 75, 3, 4]), "abstract")).status).toBe(400);
    const large = await startUpload(new Request("http://localhost:3101/api/uploads", { method: "POST", headers: origin, body: JSON.stringify({ name: "big.pdf", size: 900 * 1024 * 1024 }) }));
    expect(large.status).toBe(400);
    expect(await db.document.count({ where: { name: { in: ["run", "photo", "sheet", "big"] } } })).toBe(0);
  });

  it("serves a stored file to a signed-in partner with safe headers", async () => {
    const finished = await upload("notes.txt", new TextEncoder().encode("Private notes"), "document");
    const { id } = (await finished.json()) as { id: string };
    const response = await download(new Request(`http://localhost:3101/api/documents/${id}?download`) as never, at(id) as never);
    expect(await response.text()).toBe("Private notes");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("An abstract fills in the project form", () => {
  const send = async (name: string, text: string, links: object = {}) => ((await (await upload(name, new TextEncoder().encode(text), "abstract", links)).json()) as { id: string }).id;

  it("gives the form's values, and the file ends up with the converted project", async () => {
    const lead = ok(await createLead(leadInput({ clientName: "Sample Client", phone: "9400077777" })));
    const documentId = await send("student.txt", SOURCE, { leadId: lead.id });
    const { values, labels } = ok(await readAbstractForProject({ documentId }));
    expect(values).toMatchObject({ name: "Crop Disease Detection using Deep Learning", category: "AI_ML", college: "new:Example College of Engineering, Kollam", department: "new:Computer Science and Engineering", academicYear: "2025-26", client: "new:Anjali Krishnan" });
    expect(values.description).toMatch(/leaf diseases[\s\S]*Modules:[\s\S]*Technologies: Python/);
    expect(values.notes).toMatch(/Students: Anjali Krishnan, Rahul Varma[\s\S]*ECE21CS045[\s\S]*Guide: Dr. Meera Nair/);
    expect(labels).toEqual({});

    const { name, description, college, department, academicYear, notes } = values;
    const project = ok(await createProject(projectInput({ leadId: lead.id, abstractId: documentId, client: "new:Sample Client", clientPhone: "9400077777", name: name!, description: description!, college: college!, department: department!, academicYear: academicYear!, notes: notes! })));
    const stored = await db.project.findUniqueOrThrow({ where: { id: project.id }, include: { college: true, department: true, documents: true } });
    expect(stored).toMatchObject({ name, academicYear, college: { name: "Example College of Engineering, Kollam" }, department: { name: "Computer Science and Engineering" } });
    expect(stored.documents.map((item) => item.id)).toEqual([documentId]);
    // The same reading waits under Abstracts, without the student's details.
    const source = await db.abstractSourceDocument.findUniqueOrThrow({ where: { documentId } });
    for (const pattern of PRIVATE) expect(JSON.stringify((source.draft as unknown as Draft).content)).not.toMatch(pattern);

    // Next time the college and department are known, so they are chosen instead of added again.
    const again = ok(await readAbstractForProject({ documentId: await send("another.txt", SOURCE) }));
    expect(again.values).toMatchObject({ college: stored.collegeId, department: stored.departmentId });
    expect(again.labels).toEqual({ [stored.collegeId!]: stored.college!.name, [stored.departmentId!]: stored.department!.name });
    const plain = ok(await createProject(projectInput({ name: "Without an enquiry", abstractId: again.documentId })));
    expect(await db.document.findUniqueOrThrow({ where: { id: again.documentId } })).toMatchObject({ projectId: plain.id });
    // A file that already belongs to a project stays there.
    ok(await createProject(projectInput({ name: "Another one", abstractId: again.documentId })));
    expect(await db.document.findUniqueOrThrow({ where: { id: again.documentId } })).toMatchObject({ projectId: plain.id });
  });

  it("fills in a new enquiry the same way, and stays with it", async () => {
    const documentId = await send("walk-in.txt", `${SOURCE}\nContact: 9400066601, anjali@example.com`);
    const { values } = ok(await readAbstractForProject({ documentId }));
    expect(values).toMatchObject({ student: "Anjali Krishnan", clientPhone: "9400066601", email: "anjali@example.com" });
    const lead = ok(await createLead(leadInput({ clientName: values.student, phone: values.clientPhone, abstractId: documentId, projectTitle: values.name })));
    expect(await db.document.findUniqueOrThrow({ where: { id: documentId } })).toMatchObject({ leadId: lead.id, projectId: null });
    // A second enquiry cannot take the file away.
    ok(await createLead(leadInput({ clientName: "Someone Else", phone: "9400066602", abstractId: documentId })));
    expect(await db.document.findUniqueOrThrow({ where: { id: documentId } })).toMatchObject({ leadId: lead.id });
  });

  it("says why a file cannot be read", async () => {
    expect(fails(await readAbstractForProject({ documentId: await send("scan.txt", "scan") })).error).toMatch(/No readable text/);
    expect(fails(await readAbstractForProject({ documentId: "nothing" })).code).toBe("NOT_FOUND");
  });
});
