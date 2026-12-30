import { beforeAll, describe, expect, it } from "vitest";
import { createLead } from "@/actions/crm";
import { convertLead } from "@/actions/projects";
import { addDays, toDay, today } from "@/lib/dates";
import { db } from "@/server/db";
import { createWorld, fails, key, leadInput, ok, signIn, type World } from "../support/world";

let world: World;
beforeAll(async () => {
  world = await createWorld();
  await signIn();
});

const convertInput = (leadId: string, changes: object = {}) => ({ leadId, name: "Board project", client: "new:Board Client", category: "SOFTWARE" as const, projectType: "BCA" as const, agreed: "5000", deadline: "", stage: "CONFIRMED" as const, received: "", paidOn: today(), method: "UPI" as const, idempotencyKey: key(), ...changes });

describe("an enquiry converted from the board", () => {
  it("becomes a project with its details and the advance, in one save", async () => {
    const lead = ok(await createLead(leadInput({ clientName: "Board One", phone: "9400077701", college: "new:Board College", course: "BCA", requirements: "Hostel mess app", quoted: "6000", assignedPartnerId: world.partner2, notes: "Call in the evening" })));
    const paidOn = addDays(today(), -3);
    const project = ok(await convertLead(convertInput(lead.id, { client: "new:Board One", stage: "ADVANCE", received: "1,000", paidOn, method: "CASH", deadline: addDays(today(), 20) })));

    const saved = await db.project.findUniqueOrThrow({ where: { id: project.id }, include: { college: true, client: true, payments: true, allocations: { where: { assigned: true } } } });
    expect(saved).toMatchObject({ leadId: lead.id, name: "Board project", status: "CONFIRMED", projectType: "BCA", course: "BCA", description: "Hostel mess app", notes: "Call in the evening", agreedPaise: 500_000n, quotedPaise: 600_000n });
    expect(saved.college?.name).toBe("Board College");
    expect(saved.client).toMatchObject({ name: "Board One", phone: "9400077701" });
    expect(saved.allocations.map((row) => row.partnerId)).toEqual([world.partner2]);
    expect(toDay(saved.confirmedOn)).toBe(paidOn);
    expect(saved.payments).toHaveLength(1);
    expect(saved.payments[0]).toMatchObject({ amountPaise: 100_000n, type: "ADVANCE", method: "CASH" });
    expect(await db.financialTransaction.count({ where: { projectId: project.id } })).toBe(1);
    expect(await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({ status: "CONFIRMED", clientId: saved.clientId });

    // A second drop of the same card changes nothing.
    expect(fails(await convertLead(convertInput(lead.id, { stage: "ADVANCE", received: "1000" }))).code).toBe("CONFLICT");
    expect(await db.payment.count({ where: { projectId: project.id } })).toBe(1);
  });

  it("asks for the advance, and never takes more than was agreed", async () => {
    const lead = ok(await createLead(leadInput({ clientName: "Board Two", phone: "9400077702" })));
    expect(fails(await convertLead(convertInput(lead.id, { stage: "ADVANCE" }))).fields).toHaveProperty("received");
    expect(fails(await convertLead(convertInput(lead.id, { stage: "WORK", received: "5001" }))).fields).toHaveProperty("received");
    expect(await db.project.count({ where: { leadId: lead.id } })).toBe(0);

    // The amount is not used when the card goes to Confirmed.
    const project = ok(await convertLead(convertInput(lead.id, { client: "new:Board Two", received: "9999" })));
    expect(await db.payment.count({ where: { projectId: project.id } })).toBe(0);
  });

  it("saves nothing at all until a shared phone number is confirmed", async () => {
    const lead = ok(await createLead({ ...leadInput({ clientName: "Board Three", phone: "9400077701" }), confirmed: true }));
    await db.lead.update({ where: { id: lead.id }, data: { clientId: null } });
    const input = convertInput(lead.id, { client: "new:Board Three", stage: "HANDED_OVER", received: "5000" });
    expect(fails(await convertLead(input)).code).toBe("CONFIRM");
    expect(await db.client.count({ where: { name: "Board Three" } })).toBe(0);
    const project = ok(await convertLead({ ...input, confirmed: true }));
    expect(await db.project.findUniqueOrThrow({ where: { id: project.id }, include: { payments: true } })).toMatchObject({ status: "DELIVERED", progress: 100, payments: [{ type: "FINAL_PAYMENT", amountPaise: 500_000n }] });
  });
});
