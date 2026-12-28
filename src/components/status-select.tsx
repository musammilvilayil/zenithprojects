"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/filters";
import type { ActionResult } from "@/lib/action-result";
import type { Option } from "@/lib/labels";

/** Changes one field straight from a page. The server decides; a refusal puts the old value back. */
export function StatusSelect({ id, value, options, action, label, successMessage }: {
  id: string;
  value: string;
  options: Option[];
  action: (input: { id: string; status: never }) => Promise<ActionResult<unknown>>;
  label: string;
  successMessage?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [shown, show] = useOptimistic(value);
  return (
    <div aria-busy={pending}>
      <NativeSelect
        aria-label={label}
        value={shown}
        options={options}
        className="text-foreground"
        onChange={(next) =>
          startTransition(async () => {
            show(next);
            try {
              const result = await action({ id, status: next as never });
              if (!result.ok) toast.error(result.error, { duration: 8000 });
              else toast.success(successMessage ?? "Status updated");
            } catch {
              toast.error("The server could not be reached, so nothing was changed.");
            }
          })
        }
      />
    </div>
  );
}
