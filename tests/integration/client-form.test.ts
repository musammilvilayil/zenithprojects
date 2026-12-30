import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sendClientForm, startClientFile } from "@/actions/client-form";
import { createLead } from "@/actions/crm";
import { readAbstractForProject } from "@/actions/projects";
import * as clientFile from "@/app/api/client-form/files/[id]/route";
import { addDays, toDay, today } from "@/lib/dates";
import { findDuplicateLeads } from "@/server/crm/service";
import { db } from "@/server/db";
import { startUpload } from "@/server/documents/service";
import { requestHeaders } from "../support/request";
import { createWorld, fails, key, leadInput, ok, signIn, signOut, type World } from "../support/world";

let world: World;
beforeAll(async () => {
  world = await createWorld();
});
beforeEach(() => signOut());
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
  budget: "",
  heardFrom: "",
  ...changes,
});
const origin = { origin: "http://localhost:3101", host: "localhost:3101" };
const put = (id: string, body: string) => clientFile.PUT(new Request(`http://localhost:3101/api/client-form/files/${id}`, { method: "PUT", headers: origin, body }), { params: Promise.resolve({ id }) });
const TEXT = "TITLE\nSmart Parking Finder\n\nABSTRACT\nThis project finds free parking places with sensors and shows them in an app. It helps drivers in busy towns save time and fuel.\n";

/** Sends a file the way the browser does and returns its id. */
async function upload(name = "abstract.txt", body = TEXT): Promise<string> {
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
    ok(await sendClientForm(form({ name: "Abstract Client", phone: "+91 90000 00102", email: "Client@Example.com", idea: "HAS_ABSTRACT", documentId, details: "", team: "Asha\nBinu", neededBy: due, budget: "12,000", heardFrom: "A senior" })));
    const lead = await leadOf("Abstract Client");
    expect(lead).toMatchObject({ phone: "+919000000102", email: "client@example.com", course: "BTech", academicYear: "2026-27", projectType: "BTECH", ideaStage: "HAS_ABSTRACT", budgetPaise: 1_200_000n, referralSource: "CLIENT_FORM", status: "NEW", requirements: "See the abstract: abstract.txt", notes: "Team:\nAsha\nBinu\n\nHeard about us from: A senior" });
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
    expect(await wrong({ details: "" })).toEqual(["details"]);
    expect(await wrong({ idea: "" })).toEqual(["idea"]);
    expect(await wrong({ idea: "HAS_ABSTRACT", details: "" })).toEqual(["file"]);
    expect(await wrong({ neededBy: addDays(today(), -1) })).toEqual(["neededBy"]);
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
