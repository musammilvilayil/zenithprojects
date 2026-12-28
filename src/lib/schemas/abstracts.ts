import { z } from "zod";
import { SECTION_LABEL, type SectionKey } from "../abstracts/sections";
import { ABSTRACT_STATUS, DIFFICULTY, GENERATED_STATUS, GENERATION_MODE, keys, PROJECT_CATEGORY } from "../labels";
import { confirmed, id, lines, longText, optionalId, optionalText, tags, text } from "./fields";

export const ideaSchema = z.object({
  title: text("a title", 250),
  abstract: longText(20_000),
  introduction: longText(20_000),
  problemStatement: longText(20_000),
  objectives: lines,
  proposedSystem: longText(20_000),
  methodology: longText(20_000),
  modules: lines,
  features: lines,
  technologies: lines,
  expectedOutcomes: longText(20_000),
  conclusion: longText(20_000),
  references: lines,
  category: z.enum(keys(PROJECT_CATEGORY)),
  tags,
  difficulty: z.enum(keys(DIFFICULTY)),
  status: z.enum(keys(ABSTRACT_STATUS)),
  sourceId: optionalId,
  confirmed,
});
export type IdeaInput = z.output<typeof ideaSchema>;

export const ideaStatusSchema = z.object({ id: id("an idea"), status: z.enum(keys(ABSTRACT_STATUS)) });
export const generateSchema = z.object({ ideaId: id("an idea"), templateId: id("a template"), mode: z.enum(keys(GENERATION_MODE)), projectId: optionalId });

const sectionKey = z.enum(keys(SECTION_LABEL) as [SectionKey, ...SectionKey[]]);

export const generatedSchema = z.object({
  id: id("an abstract"),
  title: text("a title", 250),
  status: z.enum(keys(GENERATED_STATUS)),
  projectId: optionalId,
  sections: z.array(z.object({ key: sectionKey, heading: text("a heading", 80), body: z.string().max(20_000), items: z.string().max(20_000) })).max(20),
});
export type GeneratedInput = z.output<typeof generatedSchema>;

export const templateSchema = z.object({
  id: optionalId,
  name: text("a template name", 80),
  companyName: text("the name shown at the top", 80),
  tagline: optionalText(120),
  footerText: optionalText(160),
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i, "Enter a colour like #9A7B1F"),
  showLogo: z.boolean(),
  defaultConclusion: longText(2000),
  sections: z.array(z.object({ key: sectionKey, heading: text("a heading", 80), enabled: z.boolean() })).min(1).max(20).refine((items) => items.some((item) => item.enabled), "Keep at least one section switched on"),
});
export type TemplateInput = z.output<typeof templateSchema>;
