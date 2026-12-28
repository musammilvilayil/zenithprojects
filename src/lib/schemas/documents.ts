import { z } from "zod";
import { DOCUMENT_CATEGORY, keys } from "../labels";
import { id, optionalId, optionalText, text } from "./fields";

export const uploadSchema = z.object({
  name: z.string().trim().min(1, "The file needs a name").max(200, "The file name is too long"),
  size: z.number().int().positive("This file is empty"),
  purpose: z.enum(["document", "abstract"]).default("document"),
  category: z.enum(keys(DOCUMENT_CATEGORY)).default("OTHER"),
  projectId: optionalId,
  clientId: optionalId,
  leadId: optionalId,
  expenseId: optionalId,
});
export type UploadInput = z.output<typeof uploadSchema>;

export const documentSchema = z.object({
  id: id("a document"),
  name: text("a name", 200),
  category: z.enum(keys(DOCUMENT_CATEGORY)),
  projectId: optionalId,
  clientId: optionalId,
  notes: optionalText(1000),
});
