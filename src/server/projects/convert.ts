import "server-only";
import { today } from "@/lib/dates";
import { STAGE_STATUS } from "@/lib/pipeline";
import { projectSchema, type ConvertLeadInput } from "@/lib/schemas/projects";
import { transaction } from "../db";
import { AppError, notFound } from "../errors";
import { recordPaymentIn } from "../finance/record";
import { readProfitRules } from "../settings";
import { createProjectIn } from "./service";
import { leadProjectDefaults } from "./view";

/**
 * Turns an enquiry into a project in one step, with the money already received if there is any.
 * What the short form does not ask comes from the enquiry and the business rules, as in the full form.
 */
export async function convertLead(input: ConvertLeadInput, userId: string): Promise<{ id: string; number: number }> {
  return transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id: input.leadId } });
    if (!lead) throw notFound("That enquiry");
    const partners = await tx.partner.findMany({ orderBy: { position: "asc" }, select: { id: true } });
    const rules = await readProfitRules(tx);
    const { name, client, category, projectType, agreed, deadline, confirmed, stage } = input;
    const known = projectSchema.safeParse({ ...leadProjectDefaults({ ...lead, category }, rules, partners.map((partner) => partner.id)), name, agreed: "0" });
    if (!known.success) throw new AppError(`${known.error.issues[0]!.message}. Use the full form for this enquiry.`, "INVALID");
    const received = stage === "CONFIRMED" ? null : input.received;
    const confirmedOn = received && input.paidOn < today() ? input.paidOn : today();
    const project = await createProjectIn(tx, { ...known.data, client, category, projectType, agreed, deadline, confirmed, confirmedOn, status: STAGE_STATUS[stage] }, userId);
    if (received) {
      await recordPaymentIn(tx, { projectId: project.id, type: received === agreed ? "FINAL_PAYMENT" : "ADVANCE", label: null, amount: received, paidOn: input.paidOn, method: input.method, reference: null, notes: null, idempotencyKey: input.idempotencyKey, confirmed }, userId);
    }
    return project;
  });
}
