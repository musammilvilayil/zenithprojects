"use server";

import { z } from "zod";
import { LEAD_ACTIVITY } from "@/lib/labels";
import { archiveSchema, clientSchema, collegeSchema, followUpDoneSchema, followUpSchema, idSchema, leadActivitySchema, leadSchema, leadStatusSchema, mergeLeadsSchema, referralSchema } from "@/lib/schemas/crm";
import { action } from "@/server/action";
import { audit } from "@/server/audit";
import * as crm from "@/server/crm/service";
import { transaction } from "@/server/db";
import { notFound } from "@/server/errors";

const withId = z.object({ id: z.string().max(60).nullish() });

export const createLead = action("crm.manage", leadSchema.and(z.object({ conversationId: z.string().max(60).nullish() })), ({ conversationId, ...input }, user) =>
  crm.createLead(input, user.id, { conversationId: conversationId ?? undefined }),
);
export const updateLead = action("crm.manage", leadSchema.and(idSchema), ({ id, ...input }, user) => crm.updateLead(id, input, user.id));
export const setLeadStatus = action("crm.manage", leadStatusSchema, (input, user) => crm.setLeadStatus(input, user.id));
export const mergeLeads = action("crm.manage", mergeLeadsSchema, (input, user) => crm.mergeLeads(input, user.id));
export const addFollowUp = action("crm.manage", followUpSchema, (input, user) => crm.addFollowUp(input, user.id));
export const completeFollowUp = action("crm.manage", followUpDoneSchema, (input, user) => crm.completeFollowUp(input, user.id));

export const addLeadActivity = action("crm.manage", leadActivitySchema, ({ leadId, type, body }, user) =>
  transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id: leadId }, select: { clientName: true } });
    if (!lead) throw notFound("That lead");
    await tx.leadActivity.create({ data: { leadId, type, body, userId: user.id } });
    await audit(tx, { userId: user.id, action: "lead.activity", entity: "Lead", entityId: leadId, summary: `${LEAD_ACTIVITY[type]} added for ${lead.clientName}` });
    return null;
  }),
);

export const archiveLead = action("crm.manage", archiveSchema, ({ id, archived }, user) =>
  transaction(async (tx) => {
    const lead = await tx.lead.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId: user.id, action: archived ? "lead.archived" : "lead.restored", entity: "Lead", entityId: id, summary: `${archived ? "Archived" : "Restored"} enquiry from ${lead.clientName}` });
    return null;
  }),
);

export const deleteLead = action("crm.manage", idSchema, ({ id }, user) =>
  transaction(async (tx) => {
    const lead = await tx.lead.delete({ where: { id } });
    await audit(tx, { userId: user.id, action: "lead.deleted", entity: "Lead", entityId: id, summary: `Deleted enquiry from ${lead.clientName}`, before: lead });
    return null;
  }),
);

export const saveClient = action("crm.manage", clientSchema.and(withId), async ({ id, ...input }, user) => ({ id: await crm.saveClient(id || null, input, user.id) }));
export const archiveClient = action("crm.manage", archiveSchema, ({ id, archived }, user) =>
  transaction(async (tx) => {
    const client = await tx.client.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId: user.id, action: archived ? "client.archived" : "client.restored", entity: "Client", entityId: id, summary: `${archived ? "Archived" : "Restored"} client ${client.name}` });
    return null;
  }),
);
export const deleteClient = action("crm.manage", idSchema, ({ id }, user) =>
  transaction(async (tx) => {
    const client = await tx.client.delete({ where: { id } });
    await audit(tx, { userId: user.id, action: "client.deleted", entity: "Client", entityId: id, summary: `Deleted client ${client.name}`, before: client });
    return null;
  }),
);

export const saveCollege = action("crm.manage", collegeSchema.and(withId), async ({ id, ...input }, user) => ({ id: await crm.saveCollege(id || null, input, user.id) }));
export const archiveCollege = action("crm.manage", archiveSchema, ({ id, archived }, user) =>
  transaction(async (tx) => {
    const college = await tx.college.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId: user.id, action: archived ? "college.archived" : "college.restored", entity: "College", entityId: id, summary: `${archived ? "Archived" : "Restored"} college ${college.name}` });
    return null;
  }),
);
export const deleteCollege = action("crm.manage", idSchema, ({ id }, user) =>
  transaction(async (tx) => {
    const college = await tx.college.delete({ where: { id } });
    await audit(tx, { userId: user.id, action: "college.deleted", entity: "College", entityId: id, summary: `Deleted college ${college.name}`, before: college });
    return null;
  }),
);

export const saveReferral = action("crm.manage", referralSchema.and(withId), async ({ id, ...input }, user) => ({ id: await crm.saveReferral(id || null, input, user.id) }));
export const setReferralActive = action("crm.manage", archiveSchema, ({ id, archived }, user) =>
  transaction(async (tx) => {
    const referral = await tx.referral.update({ where: { id }, data: { status: archived ? "INACTIVE" : "ACTIVE" } });
    await audit(tx, { userId: user.id, action: archived ? "referral.deactivated" : "referral.activated", entity: "Referral", entityId: id, summary: `${archived ? "Deactivated" : "Activated"} referral person ${referral.name}` });
    return null;
  }),
);
export const deleteReferral = action("crm.manage", idSchema, ({ id }, user) =>
  transaction(async (tx) => {
    const referral = await tx.referral.delete({ where: { id } });
    await audit(tx, { userId: user.id, action: "referral.deleted", entity: "Referral", entityId: id, summary: `Deleted referral person ${referral.name}`, before: referral });
    return null;
  }),
);
