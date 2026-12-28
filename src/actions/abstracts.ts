"use server";

import { z } from "zod";
import { generatedSchema, generateSchema, ideaSchema, ideaStatusSchema, templateSchema } from "@/lib/schemas/abstracts";
import { idSchema } from "@/lib/schemas/crm";
import * as abstracts from "@/server/abstracts/service";
import { extractAbstract } from "@/server/abstracts/extract";
import { action } from "@/server/action";
import { enforce } from "@/server/rate-limit";

export const extract = action("abstracts.manage", z.object({ documentId: z.string().min(1).max(60) }), async ({ documentId }, user) => {
  await enforce(`extract:${user.id}`, 40, 600);
  return { sourceId: await extractAbstract(documentId, user.id) };
});
export const saveIdea = action("abstracts.manage", ideaSchema.and(z.object({ id: z.string().max(60).nullish() })), async ({ id, ...input }, user) => ({ id: await abstracts.saveIdea(id || null, input, user.id) }));
export const setIdeaStatus = action("abstracts.manage", ideaStatusSchema, (input, user) => abstracts.setIdeaStatus(input, user.id));
export const deleteIdea = action("abstracts.manage", idSchema, async ({ id }, user) => {
  await abstracts.deleteIdea(id, user.id);
  return null;
});
export const generateAbstract = action("abstracts.manage", generateSchema, async (input, user) => {
  await enforce(`ai:${user.id}`, 30, 600);
  return { id: await abstracts.generateAbstract(input, user.id) };
});
export const updateGenerated = action("abstracts.manage", generatedSchema, (input, user) => abstracts.updateGenerated(input, user.id));
export const deleteGenerated = action("abstracts.manage", idSchema, async ({ id }, user) => {
  await abstracts.deleteGenerated(id, user.id);
  return null;
});
export const saveTemplate = action("abstracts.manage", templateSchema, async (input, user) => ({ id: await abstracts.saveTemplate(input, user.id) }));
