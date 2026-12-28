"use client";

import { Trash2 } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { addMilestone, addProjectCommission, deleteInstallment, deleteMilestone, setProjectProgress, toggleMilestone } from "@/actions/projects";
import { commissionFields } from "@/components/crm/fields";
import { AutoForm } from "@/components/form/auto-form";
import { ActionButton, FormDialog } from "@/components/form/dialogs";
import { ProgressBar } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { milestoneSchema, projectCommissionSchema } from "@/lib/schemas/projects";

export function ProgressControl({ id, progress, auto }: { id: string; progress: number; auto: boolean }) {
  const [value, setValue] = useState(progress);
  const [seen, setSeen] = useState(progress);
  const [pending, startTransition] = useTransition();
  if (seen !== progress) {
    setSeen(progress);
    setValue(progress);
  }
  const save = (next: { progress: number; autoProgress: boolean }) =>
    startTransition(async () => {
      const result = await setProjectProgress({ id, ...next }).catch(() => null);
      if (!result?.ok) {
        setValue(progress);
        toast.error(result?.error ?? "The server could not be reached, so nothing was changed.");
      }
    });
  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <ProgressBar value={value} label="Project progress" />
      <div className="flex items-center gap-2">
        <Switch id="auto-progress" checked={auto} disabled={pending} onCheckedChange={(checked) => save({ progress: value, autoProgress: checked })} />
        <Label htmlFor="auto-progress" className="font-normal text-muted-foreground">
          Work it out from finished tasks
        </Label>
      </div>
      {!auto && (
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={value}
          aria-label="Set progress"
          className="w-full accent-gold"
          onChange={(event) => setValue(Number(event.target.value))}
          onPointerUp={() => value !== progress && save({ progress: value, autoProgress: false })}
          onKeyUp={() => value !== progress && save({ progress: value, autoProgress: false })}
        />
      )}
    </div>
  );
}

export interface MilestoneInfo {
  id: string;
  title: string;
  due: string | null;
  tone: "late" | "soon" | null;
  done: boolean;
}

export function Milestones({ projectId, items }: { projectId: string; items: MilestoneInfo[] }) {
  const [shown, mark] = useOptimistic(items, (current, change: { id: string; done: boolean }) => current.map((item) => (item.id === change.id ? { ...item, done: change.done } : item)));
  const [, startTransition] = useTransition();
  const [round, setRound] = useState(0);
  return (
    <div className="flex flex-col gap-4">
      {shown.length > 0 && (
        <ul className="divide-y">
          {shown.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2 first:pt-0">
              <Checkbox
                checked={item.done}
                aria-label={item.title}
                onCheckedChange={(checked) =>
                  startTransition(async () => {
                    mark({ id: item.id, done: checked === true });
                    const result = await toggleMilestone({ id: item.id, done: checked === true }).catch(() => null);
                    if (!result?.ok) toast.error(result?.error ?? "The server could not be reached, so nothing was changed.");
                  })
                }
              />
              <span className={cn("min-w-0 flex-1 text-sm break-words", item.done && "text-faint line-through")}>{item.title}</span>
              {item.due && <span className={cn("shrink-0 text-xs text-muted-foreground", !item.done && item.tone === "late" && "text-danger", !item.done && item.tone === "soon" && "text-warning")}>{item.due}</span>}
              <ActionButton variant="ghost" size="icon-sm" action={deleteMilestone} input={{ id: item.id }} aria-label={`Delete ${item.title}`} confirm={{ title: "Delete this milestone?", description: item.title, label: "Delete", destructive: true }}>
                <Trash2 aria-hidden />
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
      <AutoForm
        key={round}
        compact
        schema={milestoneSchema}
        action={addMilestone}
        defaults={{ projectId, title: "", dueDate: "" }}
        submitLabel="Add milestone"
        onSuccess={() => setRound(round + 1)}
        groups={[{ fields: [{ name: "title", label: "New milestone", placeholder: "First demo to the client" }, { name: "dueDate", label: "Due", type: "date" }] }]}
      />
    </div>
  );
}

export function RemoveInstallment({ id, name }: { id: string; name: string }) {
  return (
    <ActionButton variant="ghost" size="icon-sm" action={deleteInstallment} input={{ id }} aria-label={`Remove ${name} from the plan`} successMessage="Removed from the plan" confirm={{ title: "Remove this instalment from the plan?", description: `${name}. Payments already recorded are not affected.`, label: "Remove", destructive: true }}>
      <Trash2 aria-hidden />
    </ActionButton>
  );
}

export function AddCommissionDialog({ projectId, referral }: { projectId: string; referral: { id: string; name: string } | null }) {
  return (
    <FormDialog
      title="Add a referral commission"
      trigger={
        <Button size="sm" variant="outline">
          Add commission
        </Button>
      }
      schema={projectCommissionSchema}
      action={addProjectCommission}
      defaults={{ projectId, referralId: referral?.id ?? "", commissionMode: "DEFAULT", commissionType: "PERCENTAGE", rate: "", fixed: "", basis: "AGREED_AMOUNT", customBasis: "" }}
      labels={referral ? { [referral.id]: referral.name } : {}}
      submitLabel="Add commission"
      successMessage="Commission added"
      groups={[
        {
          fields: [
            { name: "referralId", label: "Referral person", type: "combo", source: "referrals", required: true, full: true },
            { name: "commissionMode", label: "Rate", type: "select", full: true, options: [{ value: "DEFAULT", label: "Use their current rate" }, { value: "PROJECT", label: "Set a rate only for this project" }] },
            ...commissionFields((values) => values.commissionMode === "PROJECT"),
            { name: "customBasis", label: "Amount the percentage applies to", type: "money", show: (values) => values.commissionMode === "PROJECT" && values.commissionType === "PERCENTAGE" && values.basis === "CUSTOM_AMOUNT" },
          ],
        },
      ]}
    />
  );
}
