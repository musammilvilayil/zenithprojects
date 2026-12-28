import { beforeAll, describe, expect, it } from "vitest";
import { addFollowUp, addLeadActivity, createLead, deleteClient, deleteLead, deleteReferral, mergeLeads, saveClient, saveCollege, saveReferral, setLeadStatus, updateLead } from "@/actions/crm";
import { createProject } from "@/actions/projects";
import { addDays, toDay, today } from "@/lib/dates";
import { db } from "@/server/db";
import { createWorld, fails, leadInput, ok, projectInput, referralInput, signIn, type World } from "../support/world";

let world: World;
beforeAll(async () => {
  world = await createWorld();
  await signIn();
});

describe("Workflow A: enquiry to project", () => {
  it("keeps every detail when a lead becomes a project", async () => {
    const referral = ok(await saveReferral(referralInput({ name: "Ravi Menon" })));
    const lead = ok(
      await createLead(
        leadInput({
          clientName: "Anu Joseph",
          phone: "+91 94000 11111",
          email: "Anu@Example.com",
          college: "new:Test Engineering College",
          department: "new:Computer Science",
          course: "BTech CSE",
          academicYear: "2026-27",
          requirements: "Crop disease detection with a mobile app",
          quoted: "35,000",
          referralSource: "REFERRAL_PERSON",
          referralId: referral.id,
          assignedPartnerId: world.partner2,
          followUpDate: addDays(today(), 2),
          notes: "Prefers calls after 5",
        }),
      ),
    );
    ok(await addLeadActivity({ leadId: lead.id, type: "CALL", body: "Agreed on the scope" }));
    const stored = await db.lead.findUniqueOrThrow({ where: { id: lead.id }, include: { college: true, department: true, activities: true, followUps: true } });
    expect(stored).toMatchObject({ phone: "+919400011111", email: "anu@example.com", quotedPaise: 3_500_000n, referralId: referral.id, assignedPartnerId: world.partner2 });
    expect(stored.college?.name).toBe("Test Engineering College");
    expect(stored.followUps).toHaveLength(1);

    const document = await db.document.create({ data: { name: "brief.pdf", originalName: "brief.pdf", mimeType: "application/pdf", sizeBytes: 10, storageKey: "k1", storageDriver: "local", category: "CLIENT_DOCUMENT", status: "READY", leadId: lead.id, uploadedById: world.owner } });
    const project = ok(
      await createProject(
        projectInput({
          name: "Crop disease detection",
          leadId: lead.id,
          client: "new:Anu Joseph",
          clientPhone: "9400011111",
          college: stored.collegeId!,
          department: stored.departmentId!,
          course: "BTech CSE",
          academicYear: "2026-27",
          description: stored.requirements!,
          quoted: "35000",
          agreed: "30000",
          referralSource: "REFERRAL_PERSON",
          referralId: referral.id,
        }),
      ),
    );
    const saved = await db.project.findUniqueOrThrow({ where: { id: project.id }, include: { client: true, commissions: true, allocations: true } });
    expect(saved).toMatchObject({ leadId: lead.id, collegeId: stored.collegeId, departmentId: stored.departmentId, course: "BTech CSE", academicYear: "2026-27", quotedPaise: 3_500_000n, agreedPaise: 3_000_000n, referralId: referral.id, description: "Crop disease detection with a mobile app" });
    expect(saved.client).toMatchObject({ name: "Anu Joseph", collegeId: stored.collegeId });
    expect(saved.commissions).toHaveLength(1);
    expect(saved.allocations.map((row) => row.shareBps)).toEqual([5000, 5000]);
    const after = await db.lead.findUniqueOrThrow({ where: { id: lead.id }, include: { activities: true } });
    expect(after).toMatchObject({ status: "CONFIRMED", clientId: saved.clientId, notes: "Prefers calls after 5" });
    expect(after.activities.length).toBeGreaterThanOrEqual(3);
    expect(await db.document.findUniqueOrThrow({ where: { id: document.id } })).toMatchObject({ projectId: project.id, clientId: saved.clientId, leadId: lead.id });

    // The same lead cannot be converted twice.
    expect(fails(await createProject(projectInput({ leadId: lead.id }))).code).toBe("CONFLICT");
  });
});

describe("Duplicates", () => {
  it("stops on a shared phone number however it is typed, and allows it once confirmed", async () => {
    const first = ok(await createLead(leadInput({ clientName: "Binu", phone: "94470 22222" })));
    const again = leadInput({ clientName: "Binu K", phone: "", whatsapp: "+91-9447022222" });
    expect(fails(await createLead(again)).code).toBe("CONFIRM");
    const second = ok(await createLead({ ...again, email: "binu@example.com", confirmed: true }));
    ok(await addFollowUp({ leadId: second.id, dueOn: today(), note: "Call back", partnerId: "" }));

    ok(await mergeLeads({ keepId: first.id, mergeId: second.id }));
    const kept = await db.lead.findUniqueOrThrow({ where: { id: first.id }, include: { followUps: true } });
    expect(kept.email).toBe("binu@example.com");
    expect(kept.followUps).toHaveLength(1);
    expect((await db.lead.findUniqueOrThrow({ where: { id: second.id } })).mergedIntoId).toBe(first.id);
    expect(fails(await mergeLeads({ keepId: first.id, mergeId: second.id })).code).toBe("CONFLICT");
  });
});

describe("Editing and deleting", () => {
  it("records status changes and keeps the previous values", async () => {
    const lead = ok(await createLead(leadInput({ clientName: "Chinnu", phone: "9447033333" })));
    ok(await setLeadStatus({ id: lead.id, status: "LOST", reason: "Chose another team" }));
    ok(await updateLead({ ...leadInput({ clientName: "Chinnu P", phone: "9447033333", status: "CONTACTED" }), id: lead.id }));
    const log = await db.activityLog.findFirstOrThrow({ where: { entityId: lead.id, action: "lead.updated" } });
    expect(log.before).toMatchObject({ clientName: "Chinnu" });
    expect(log.after).toMatchObject({ clientName: "Chinnu P" });
    expect(log.userId).toBe(world.owner);
  });

  it("deletes only records nothing depends on", async () => {
    const loose = ok(await createLead(leadInput({ clientName: "Loose", phone: "9447044444" })));
    ok(await deleteLead({ id: loose.id }));
    const used = await db.project.findFirstOrThrow({ include: { client: true } });
    expect(fails(await deleteClient({ id: used.clientId })).code).toBe("CONFLICT");
    expect(fails(await deleteReferral({ id: used.referralId! })).code).toBe("CONFLICT");
    expect(fails(await deleteLead({ id: used.leadId! })).code).toBe("CONFLICT");
  });

  it("deletes an enquiry with its notes, its merged duplicates and its notifications", async () => {
    const kept = ok(await createLead(leadInput({ clientName: "Delete Me", phone: "9447066661" })));
    const twin = ok(await createLead(leadInput({ clientName: "Delete Twin", phone: "9447066662" })));
    const third = ok(await createLead(leadInput({ clientName: "Delete Third", phone: "9447066663" })));
    ok(await addLeadActivity({ leadId: kept.id, type: "NOTE", body: "Called once" }));
    ok(await addFollowUp({ leadId: kept.id, dueOn: today(), note: "Call back", partnerId: "" }));
    ok(await mergeLeads({ keepId: twin.id, mergeId: third.id }));
    ok(await mergeLeads({ keepId: kept.id, mergeId: twin.id }));
    const ids = [kept.id, twin.id, third.id];
    const links = { href: { in: ids.map((id) => `/enquiries/${id}`) } };
    expect(await db.notification.count({ where: links })).toBeGreaterThan(0);

    ok(await deleteLead({ id: kept.id }));
    expect(await db.lead.count({ where: { id: { in: ids } } })).toBe(0);
    expect(await db.leadActivity.count({ where: { leadId: { in: ids } } })).toBe(0);
    expect(await db.followUp.count({ where: { leadId: { in: ids } } })).toBe(0);
    expect(await db.notification.count({ where: links })).toBe(0);
    expect(await db.activityLog.findFirstOrThrow({ where: { entityId: kept.id, action: "lead.deleted" } })).toMatchObject({ userId: world.owner, before: { clientName: "Delete Me" } });
    expect(fails(await deleteLead({ id: kept.id })).code).toBe("NOT_FOUND");
  });

  it("validates on the server and names the field", async () => {
    expect(fails(await createLead(leadInput({ clientName: "", phone: "12" }))).fields).toMatchObject({ clientName: expect.any(String), phone: expect.any(String) });
    expect(fails(await createLead(leadInput({ phone: "9447055555", referralSource: "REFERRAL_PERSON" }))).fields).toHaveProperty("referralId");
  });

  it("saves clients and colleges, and warns about a client who already exists", async () => {
    const college = ok(await saveCollege({ name: "Example Arts College", location: "Kollam", address: "", contactName: "", contactPhone: "", contactEmail: "", departments: "Physics, Computer Applications", notes: "" }));
    expect(await db.department.count({ where: { collegeId: college.id } })).toBe(2);
    const client = { name: "Devi", phone: "9447066666", whatsapp: "", email: "", address: "", college: college.id, department: "", course: "", academicYear: "", notes: "" };
    ok(await saveClient(client));
    expect(fails(await saveClient({ ...client, name: "Devi R" })).code).toBe("CONFIRM");
  });

  it("stores the enquiry date as the Indian calendar day", async () => {
    const lead = ok(await createLead(leadInput({ clientName: "Date check", phone: "9447077777", enquiryDate: "2026-01-31" })));
    expect(toDay((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).enquiryDate)).toBe("2026-01-31");
  });
});
