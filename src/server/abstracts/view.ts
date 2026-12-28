import "server-only";
import type { Abstract } from "@/generated/prisma/client";
import { LIST_FIELDS, TEXT_FIELDS, type IdeaContent } from "@/lib/abstracts/sections";

/** Form values for an idea: lists become one item per line. */
export function ideaDefaults(content: Partial<IdeaContent>, meta: Partial<Pick<Abstract, "category" | "difficulty" | "status" | "tags" | "sourceId">> = {}) {
  return {
    title: content.title ?? "",
    ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, content[key] ?? ""])),
    ...Object.fromEntries(LIST_FIELDS.map((key) => [key, (content[key] ?? []).join("\n")])),
    category: meta.category ?? "SOFTWARE",
    difficulty: meta.difficulty ?? "INTERMEDIATE",
    status: meta.status ?? "NEEDS_REVIEW",
    tags: (meta.tags ?? []).join(", "),
    sourceId: meta.sourceId ?? "",
  };
}
