import "server-only";
import type { AbstractTemplate } from "@/generated/prisma/client";
import { DEFAULT_SECTIONS, SECTION_LABEL, type SectionKey, type TemplateSection } from "@/lib/abstracts/sections";
import type { Db } from "../db";

export async function ensureDefaultTemplate(client: Db): Promise<void> {
  if (await client.abstractTemplate.findFirst({ where: { isDefault: true }, select: { id: true } })) return;
  await client.abstractTemplate.create({
    data: {
      name: "Zenith Master Template",
      isDefault: true,
      companyName: "Zenith Softworks",
      tagline: "Project development studio",
      footerText: "Prepared by Zenith Softworks",
      sections: DEFAULT_SECTIONS as unknown as object,
    },
  });
}

/** Stored sections, with any section added in a later version appended switched off. */
export function readSections(template: Pick<AbstractTemplate, "sections">): TemplateSection[] {
  const stored = (Array.isArray(template.sections) ? template.sections : []) as unknown as TemplateSection[];
  const known = stored.filter((section) => section.key in SECTION_LABEL);
  const present = new Set(known.map((section) => section.key));
  const added = (Object.keys(SECTION_LABEL) as SectionKey[]).filter((key) => !present.has(key)).map((key) => ({ key, heading: SECTION_LABEL[key], enabled: false }));
  return [...known, ...added];
}
