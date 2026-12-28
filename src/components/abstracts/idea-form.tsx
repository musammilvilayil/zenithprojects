"use client";

import { saveIdea } from "@/actions/abstracts";
import { AutoForm, type Field, type Values } from "@/components/form/auto-form";
import { LIST_FIELDS, SECTION_LABEL, type ReviewFlags, type SectionKey } from "@/lib/abstracts/sections";
import { ABSTRACT_STATUS, DIFFICULTY, options, PROJECT_CATEGORY } from "@/lib/labels";
import { ideaSchema } from "@/lib/schemas/abstracts";

const ORDER: SectionKey[] = ["problemStatement", "abstract", "introduction", "objectives", "proposedSystem", "methodology", "modules", "features", "technologies", "expectedOutcomes", "conclusion", "references"];
const ROWS: Partial<Record<SectionKey, number>> = { abstract: 7, proposedSystem: 6, methodology: 5, introduction: 5 };

export function IdeaForm({ id, defaults, flags = {} }: { id?: string; defaults: Values; flags?: ReviewFlags }) {
  const list = (key: string) => (LIST_FIELDS as readonly string[]).includes(key);
  const flagged = (key: SectionKey | "title", hint?: string) => (flags[key] ? <span className="text-warning">Check this: {flags[key]}</span> : hint);
  const sections = ORDER.map((key): Field => ({ name: key, label: SECTION_LABEL[key], type: "textarea", rows: ROWS[key] ?? 4, hint: flagged(key, list(key) ? "One per line." : undefined) }));
  return (
    <AutoForm
      schema={ideaSchema}
      defaults={defaults}
      action={(input) => saveIdea({ ...input, id })}
      submitLabel={id ? "Save changes" : "Save to library"}
      successMessage={id ? "Idea updated" : "Saved to the idea library"}
      redirectTo={(data: { id: string }) => `/abstracts/${data.id}`}
      groups={[
        {
          title: "Idea",
          fields: [
            { name: "title", label: "Project title", required: true, full: true, hint: flagged("title") },
            { name: "category", label: "Category", type: "select", options: options(PROJECT_CATEGORY) },
            { name: "difficulty", label: "Difficulty", type: "select", options: options(DIFFICULTY) },
            { name: "tags", label: "Tags", placeholder: "agriculture, computer vision", hint: "Separate with commas." },
            { name: "status", label: "Status", type: "select", options: options(ABSTRACT_STATUS), hint: "Approve it once the content has been read through." },
          ],
        },
        { title: "Content", description: "Leave a part empty if the source does not mention it.", fields: sections },
      ]}
    />
  );
}
