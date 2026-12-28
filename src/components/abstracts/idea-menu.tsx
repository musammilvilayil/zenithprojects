"use client";

import { RecordMenu } from "@/components/record-menu";
import type { ActionResult } from "@/lib/action-result";

export function IdeaMenu({ id, name, archived, setStatus, remove }: { id: string; name: string; archived: boolean; setStatus: (input: { id: string; status: "ARCHIVED" | "NEEDS_REVIEW" }) => Promise<ActionResult<unknown>>; remove?: (input: { id: string }) => Promise<ActionResult<unknown>> }) {
  return (
    <RecordMenu
      id={id}
      name={name}
      archived={archived}
      archive={(input) => setStatus({ id: input.id, status: input.archived ? "ARCHIVED" : "NEEDS_REVIEW" })}
      remove={remove}
      backTo="/abstracts"
      archiveNote="It leaves the library list. Abstracts already made from it are kept."
    />
  );
}
