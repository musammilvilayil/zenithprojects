import { Document, Packer, Paragraph } from "docx";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sendClientForm, startClientFile } from "@/actions/client-form";
import { archiveCollege, createLead, saveCollege } from "@/actions/crm";
import * as clientFile from "@/app/api/client-form/files/[id]/route";
import { convertLead, readAbstractForProject } from "@/actions/projects";
import { addDays, toDay, today } from "@/lib/dates";
import { findDuplicateLeads } from "@/server/crm/service";
import { db } from "@/server/db";
import { sameCollege } from "@/server/crm/client-abstract";
import { listedColleges } from "@/server/crm/client-form";
import { convertDefaults } from "@/server/projects/view";
import { startUpload } from "@/server/documents/service";
import { requestHeaders, settle } from "../support/request";
import { createWorld, fails, key, leadInput, ok, signIn, signOut, type World } from "../support/world";

let world: World;
beforeAll(async () => {
  world = await createWorld();
});
beforeEach(async () => {
  await settle();
  signOut();
});
afterEach(() => requestHeaders.clear());

const form = (changes: object = {}) => ({
  key: key(),
  name: "Form Client",
  phone: "9000000101",
  whatsapp: "",
  email: "",
  projectType: "BTECH" as const,
  college: "Form College of Engineering",
  department: "Computer Science",
  course: "",
  academicYear: "2026-27",
  team: "",
  idea: "HAS_IDEA" as const,
  title: "",
  interests: [],
  details: "An app that finds free parking",
  neededBy: "",
  heardFrom: "",
  ...changes,
});
const origin = { origin: "http://localhost:3101", host: "localhost:3101" };
const put = (id: string, body: string | Uint8Array) => clientFile.PUT(new Request(`http://localhost:3101/api/client-form/files/${id}`, { method: "PUT", headers: origin, body: body as BodyInit }), { params: Promise.resolve({ id }) });
const TEXT = "TITLE\nSmart Parking Finder\n\nABSTRACT\nThis project finds free parking places with sensors and shows them in an app. It helps drivers in busy towns save time and fuel.\n";

/** Sends a file the way the browser does and returns its id. */
async function upload(name = "abstract.txt", body: string | Uint8Array = TEXT): Promise<string> {
  const { id, upload: place } = ok(await startClientFile({ name, size: Buffer.byteLength(body) }));
  expect(place.url).toBe(`/api/client-form/files/${id}`);
  expect((await put(id, body)).status).toBe(200);
  return id;
}
const leadOf = (name: string) => db.lead.findFirstOrThrow({ where: { clientName: name }, include: { college: true, department: true, documents: true, activities: true } });

describe("The client form, without signing in", () => {
  it("becomes an enquiry with every detail and the abstract", async () => {
    const due = addDays(today(), 30);
    const documentId = await upload();
    ok(await sendClientForm(form({ name: "Abstract Client", phone: "+91 90000 00102", email: "Client@Example.com", idea: "HAS_ABSTRACT", documentId, details: "", team: "Asha\nBinu", neededBy: due, heardFrom: "A senior" })));
    const lead = await leadOf("Abstract Client");
    expect(lead).toMatchObject({ phone: "+919000000102", email: "client@example.com", course: "BTech", academicYear: "2026-27", projectType: "BTECH", ideaStage: "HAS_ABSTRACT", budgetPaise: null, referralSource: "CLIENT_FORM", status: "NEW", requirements: "See the abstract: abstract.txt", notes: "Team:\nAsha\nBinu\n\nHeard about us from: A senior" });
    expect(toDay(lead.neededBy!)).toBe(due);
    expect([lead.college?.name, lead.department?.name]).toEqual(["Form College of Engineering", "Computer Science"]);
    expect(lead.documents).toMatchObject([{ id: documentId, status: "READY", category: "ABSTRACT", uploadedById: null }]);
    expect(await db.notification.count({ where: { href: `/enquiries/${lead.id}`, type: "NEW_LEAD" } })).toBe(2);
    expect(await db.activityLog.findFirstOrThrow({ where: { entityId: lead.id } })).toMatchObject({ userId: null, action: "lead.created" });
    // A finished file cannot be replaced, and a partner can fill a project from it.
    expect((await put(documentId, TEXT)).status).toBe(409);
    await signIn();
    expect(ok(await readAbstractForProject({ documentId })).values.name).toBe("Smart Parking Finder");
  });

  it("takes someone who needs an idea, with what they like", async () => {
    ok(await sendClientForm(form({ name: "No Idea Client", phone: "9000000103", idea: "NEEDS_IDEA", interests: ["AI", "DATA"], details: "I know Python" })));
    expect(await leadOf("No Idea Client")).toMatchObject({ ideaStage: "NEEDS_IDEA", category: "AI_ML", requirements: "No idea yet. Interested in: AI and machine learning, Data analysis.\n\nI know Python" });
    ok(await sendClientForm(form({ name: "Open Client", phone: "9000000104", idea: "NEEDS_IDEA", interests: ["AI", "IOT"], details: "" })));
    expect((await leadOf("Open Client")).category).toBeNull();
  });

  it("keeps college details out of business work", async () => {
    ok(await sendClientForm(form({ name: "Shop Client", phone: "9000000105", projectType: "SOFTWARE_DEVELOPMENT", team: "Left over" })));
    expect(await leadOf("Shop Client")).toMatchObject({ collegeId: null, course: null, academicYear: null, notes: null });
  });

  it("saves the same form once, and uses a known college again", async () => {
    const input = form({ name: "Twice Client", phone: "9000000106", college: "form college of engineering" });
    const results = await Promise.all([sendClientForm(input), sendClientForm(input)]);
    results.forEach(ok);
    ok(await sendClientForm(input));
    expect(await db.lead.count({ where: { clientName: "Twice Client" } })).toBe(1);
    expect(await db.college.count({ where: { nameKey: "form college of engineering" } })).toBe(1);
  });

  it("offers the colleges partners know, and not what a stranger typed", async () => {
    await signIn();
    const college = { location: "", address: "", contactName: "", contactPhone: "", contactEmail: "", notes: "", departments: "" };
    const known = ok(await saveCollege({ ...college, name: "Listed College" }));
    const old = ok(await saveCollege({ ...college, name: "Closed College" }));
    ok(await archiveCollege({ id: old.id, archived: true }));
    signOut();
    ok(await sendClientForm(form({ name: "List Client", phone: "9000000121", college: "Listed College" })));
    ok(await sendClientForm(form({ name: "Typing Client", phone: "9000000122", college: "new:Typed College" })));
    expect((await leadOf("List Client")).collegeId).toBe(known.id);
    const typed = await leadOf("Typing Client");
    expect(typed.college?.name).toBe("Typed College");
    const names = await listedColleges();
    expect(names).toContain("Listed College");
    expect(names).not.toContain("Closed College");
    expect(names).not.toContain("Typed College");

    // Once a partner has saved it, the next client can choose it.
    await signIn();
    ok(await saveCollege({ ...college, id: typed.collegeId, name: "Typed College" }));
    expect(await listedColleges()).toContain("Typed College");
  });

  it("does not tell a stranger that a number is known, but warns the partners", async () => {
    await signIn();
    ok(await createLead(leadInput({ clientName: "Known Person", phone: "9000000107" })));
    signOut();
    expect(ok(await sendClientForm(form({ name: "Same Number", phone: "9000000107" })))).toBeNull();
    const lead = await leadOf("Same Number");
    expect(await findDuplicateLeads(db, lead, lead.id)).toMatchObject([{ clientName: "Known Person", strong: true }]);
  });

  it("asks for what is missing", async () => {
    const wrong = async (changes: object) => Object.keys(fails(await sendClientForm(form(changes))).fields ?? {});
    expect(await wrong({ name: " ", phone: "900000010", projectType: "" })).toEqual(expect.arrayContaining(["name", "phone", "projectType"]));
    expect(await wrong({ college: "" })).toEqual(["college"]);
    expect(await wrong({ college: "new: " })).toEqual(["college"]);
    expect(await wrong({ details: "" })).toEqual(["details"]);
    expect(await wrong({ idea: "" })).toEqual(["idea"]);
    expect(await wrong({ idea: "HAS_ABSTRACT", details: "" })).toEqual(["file"]);
    expect(await wrong({ neededBy: addDays(today(), -1) })).toEqual(["neededBy"]);
  });
});

const ABSTRACT = `SAMPLE COLLEGE OF ENGINEERING, KOLLAM
Department of Electronics and Communication Engineering
Academic Year 2026-2027
PROJECT ABSTRACT
RIVER FLOOD WARNING WITH LOW COST SENSORS
Submitted by
Devika Menon (SCE23EC011)
Arjun Pillai (SCE23EC027)
Guide: Dr. Leela Thomas
Abstract
Villages near a river often learn about a flood too late. This project measures the water level with low cost sensors and sends a warning to phones before the water reaches the houses.
Modules
- Water level sensing
- Warning messages
- Admin page
Technologies Used
Arduino, Python, Flutter, PostgreSQL`;

async function asPdf(text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([842, 1190]);
  text.split("\n").forEach((line, index) => page.drawText(line, { x: 40, y: 1140 - index * 22, size: 9, font }));
  return pdf.save();
}
const asDocx = async (text: string) => new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children: text.split("\n").map((line) => new Paragraph(line)) }] })));
const bare = { idea: "HAS_ABSTRACT", details: "", department: "", academicYear: "" };

describe("The abstract a client sends fills in the rest", () => {
  it.each([
    ["flood.docx", "Word Client", "9000000111", () => asDocx(ABSTRACT)],
    ["flood.pdf", "Pdf Client", "9000000112", () => asPdf(ABSTRACT)],
    ["flood.txt", "Text Client", "9000000113", async () => new TextEncoder().encode(ABSTRACT)],
  ])("reads %s into the enquiry and its project", async (file, name, phone, make) => {
    ok(await sendClientForm(form({ ...bare, name, phone, college: "Sample College of Engineering", documentId: await upload(file, await make()) })));
    expect((await leadOf(name)).projectTitle).toBeNull();
    await settle();
    const lead = await leadOf(name);
    expect(lead.projectTitle).toMatch(/^river flood warning with low cost sensors$/i);
    expect(lead.requirements).toMatch(/^Villages near a river/);
    expect(lead.requirements).toContain("Water level sensing");
    expect(lead).toMatchObject({ clientName: name, phone, course: "BTech", academicYear: "2026-27" });
    expect(lead.category).not.toBeNull();
    expect([lead.college?.name, lead.department?.name]).toEqual(["Sample College of Engineering", "Electronics and Communication Engineering"]);
    expect(lead.notes).toContain("Students: Devika Menon, Arjun Pillai");
    expect(lead.activities.map((item) => item.body)).toContainEqual(expect.stringContaining(`Filled in from ${file}: Project title, Requirements, Category, Department`));

    // The short form starts with the title, and the project gets everything else.
    const start = convertDefaults({ ...lead, client: null });
    expect(start.name).toBe(lead.projectTitle);
    await signIn();
    const project = ok(await convertLead({ leadId: lead.id, name: start.name, client: start.client, category: start.category, projectType: start.projectType, agreed: "9000", deadline: "", stage: "CONFIRMED", received: "", paidOn: today(), method: "UPI", idempotencyKey: key(), confirmed: true }));
    expect(await db.project.findUniqueOrThrow({ where: { id: project.id } })).toMatchObject({ name: lead.projectTitle, description: lead.requirements, departmentId: lead.departmentId, academicYear: "2026-27", notes: lead.notes });
  });

  it("keeps what the client typed, and does not trust an abstract from another college", async () => {
    ok(await sendClientForm(form({ ...bare, name: "Careful Client", phone: "9000000114", college: "Other Arts College", title: "My flood app", details: "Only the phone app please", documentId: await upload("flood.txt", ABSTRACT) })));
    await settle();
    const lead = await leadOf("Careful Client");
    expect(lead).toMatchObject({ projectTitle: "My flood app", departmentId: null, academicYear: null });
    expect(lead.requirements).toMatch(/^Only the phone app please\n\nVillages near a river/);
    expect(lead.college?.name).toBe("Other Arts College");
    expect(lead.notes).toMatch(/College in the abstract: Sample College of Engineering/i);
    expect(sameCollege("TKM College", "TKM College of Engineering, Kollam")).toBe(true);
    expect(sameCollege("MES College, Marampally", "TKM College of Engineering, Kollam")).toBe(false);
  });

  it("still saves the enquiry when the file cannot be read, and says why", async () => {
    ok(await sendClientForm(form({ ...bare, name: "Scan Client", phone: "9000000115", documentId: await upload("scan.pdf", await asPdf("")) })));
    await settle();
    const lead = await leadOf("Scan Client");
    expect(lead).toMatchObject({ projectTitle: null, requirements: "See the abstract: scan.pdf", status: "NEW" });
    expect(lead.activities.map((item) => item.body)).toContainEqual(expect.stringContaining("may be a scanned image"));
  });
});

describe("Files sent with the form", () => {
  it("refuses other types, large files and false names, and keeps nothing of them", async () => {
    expect(fails(await startClientFile({ name: "tool.exe", size: 10 })).code).toBe("INVALID");
    expect(fails(await startClientFile({ name: "data.zip", size: 10 })).code).toBe("INVALID");
    expect(fails(await startClientFile({ name: "big.pdf", size: 11 * 1024 * 1024 })).error).toContain("limit is 10 MB");
    const documentId = await upload("fake.pdf", "not a pdf at all");
    expect(fails(await sendClientForm(form({ name: "Fake File", idea: "HAS_ABSTRACT", documentId }))).fields).toHaveProperty("file");
    expect(await db.document.count({ where: { id: documentId } })).toBe(0);
    const { id } = ok(await startClientFile({ name: "never-sent.pdf", size: 10 }));
    expect(fails(await sendClientForm(form({ name: "Fake File", idea: "HAS_ABSTRACT", documentId: id }))).fields).toHaveProperty("file");
    expect(await db.lead.count({ where: { clientName: "Fake File" } })).toBe(0);
  });

  it("cannot reach a partner's files", async () => {
    const own = await startUpload({ name: "private.txt", size: 5, purpose: "document", category: "OTHER", projectId: null, clientId: null, leadId: null, expenseId: null }, world.owner);
    expect((await put(own.id, "hello")).status).toBe(404);
    const done = await db.document.create({ data: { name: "Done", originalName: "done.txt", mimeType: "text/plain", sizeBytes: 5, storageDriver: "local", storageKey: "client-form-done", status: "READY", uploadedById: world.owner } });
    for (const documentId of [own.id, done.id]) expect(fails(await sendClientForm(form({ name: "Thief", idea: "HAS_ABSTRACT", documentId }))).fields).toHaveProperty("file");
    expect(await db.document.count({ where: { leadId: { not: null }, id: { in: [own.id, done.id] } } })).toBe(0);
  });
});

it("stops one connection from flooding the form", async () => {
  requestHeaders.set("x-forwarded-for", "203.0.113.9");
  const input = form({ name: "Flood", phone: "9000000108" });
  for (let count = 0; count < 40; count += 1) ok(await sendClientForm(input));
  expect(fails(await sendClientForm(input)).code).toBe("RATE_LIMITED");
  requestHeaders.set("x-forwarded-for", "203.0.113.10");
  ok(await sendClientForm(input));
});
