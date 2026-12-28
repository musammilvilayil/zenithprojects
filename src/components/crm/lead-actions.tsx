"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { addFollowUp, addLeadActivity, completeFollowUp, deleteLead, mergeLeads, setLeadStatus } from "@/actions/crm";
import { AutoForm } from "@/components/form/auto-form";
import { ActionButton, FormDialog } from "@/components/form/dialogs";
import { NativeSelect } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { addDays, today } from "@/lib/dates";
import { DELETE_LEAD_NOTE, LEAD_ACTIVITY, LEAD_STATUS, options, type Option } from "@/lib/labels";
import { followUpDoneSchema, followUpSchema, leadActivitySchema, leadStatusSchema } from "@/lib/schemas/crm";
import { toast } from "sonner";

const CLOSING = ["LOST", "REJECTED"];

/** Closing an enquiry asks why, so the conversion report can be trusted later. */
export function LeadStatusControl({ id, status }: { id: string; status: keyof typeof LEAD_STATUS }) {
  const [closing, setClosing] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function change(next: string) {
    if (CLOSING.includes(next)) return setClosing(next);
    setPending(true);
    const result = await setLeadStatus({ id, status: next as typeof status, reason: null }).catch(() => null);
    setPending(false);
    if (result?.ok) toast.success("Status updated");
    else toast.error(result?.error ?? "The server could not be reached, so nothing was changed.");
  }
  return (
    <div aria-busy={pending}>
      <NativeSelect aria-label="Enquiry status" value={status} onChange={(value) => void change(value)} options={options(LEAD_STATUS).filter((item) => item.value !== "CONFIRMED" || status === "CONFIRMED")} className="text-foreground" />
      {closing && (
        <FormDialog
          open
          onOpenChange={(open) => !open && setClosing(null)}
          title={closing === "LOST" ? "Mark as lost" : "Reject this enquiry"}
          schema={leadStatusSchema}
          action={setLeadStatus}
          defaults={{ id, status: closing, reason: "" }}
          submitLabel={closing === "LOST" ? "Mark as lost" : "Reject"}
          successMessage="Enquiry closed"
          groups={[{ fields: [{ name: "reason", label: "Reason", placeholder: "Price, went elsewhere, no reply", full: true }] }]}
        />
      )}
    </div>
  );
}

export function LeadNoteForm({ leadId }: { leadId: string }) {
  const [round, setRound] = useState(0);
  return (
    <AutoForm
      key={round}
      compact
      schema={leadActivitySchema}
      action={addLeadActivity}
      defaults={{ leadId, type: "NOTE", body: "" }}
      submitLabel="Add to history"
      onSuccess={() => setRound(round + 1)}
      groups={[
        {
          fields: [
            { name: "type", label: "What happened", type: "select", options: options(LEAD_ACTIVITY).filter((item) => item.value !== "STATUS" && item.value !== "SYSTEM") },
            { name: "body", label: "Details", type: "textarea", rows: 3 },
          ],
        },
      ]}
    />
  );
}

export function FollowUpDialog({ leadId, partners, partnerId }: { leadId: string; partners: Option[]; partnerId: string | null }) {
  return (
    <FormDialog
      title="Plan a follow-up"
      trigger={
        <Button variant="outline" size="sm">
          Add follow-up
        </Button>
      }
      schema={followUpSchema}
      action={addFollowUp}
      defaults={() => ({ leadId, dueOn: addDays(today(), 2), note: "", partnerId: partnerId ?? "" })}
      submitLabel="Save follow-up"
      successMessage="Follow-up planned"
      groups={[
        {
          fields: [
            { name: "dueOn", label: "Follow up on", type: "date", required: true },
            { name: "partnerId", label: "Who will do it", type: "select", options: partners, emptyOption: "Both partners" },
            { name: "note", label: "What to ask or send", full: true },
          ],
        },
      ]}
    />
  );
}

export function FollowUpDoneDialog({ id }: { id: string }) {
  return (
    <FormDialog
      title="Follow-up done"
      trigger={
        <Button variant="ghost" size="sm">
          Mark done
        </Button>
      }
      schema={followUpDoneSchema}
      action={completeFollowUp}
      defaults={{ id, outcome: "" }}
      submitLabel="Mark done"
      successMessage="Follow-up completed"
      groups={[{ fields: [{ name: "outcome", label: "What came of it", full: true, placeholder: "Will confirm after exams" }] }]}
    />
  );
}

export function DeleteLeadButton({ id, name }: { id: string; name: string }) {
  return (
    <ActionButton
      size="icon-sm"
      variant="ghost"
      aria-label={`Delete enquiry from ${name}`}
      title="Delete"
      className="text-muted-foreground hover:text-danger"
      action={deleteLead}
      input={{ id }}
      successMessage="Enquiry deleted"
      confirm={{ title: `Delete the enquiry from ${name}?`, description: DELETE_LEAD_NOTE, label: "Delete", destructive: true }}
    >
      <Trash2 aria-hidden />
    </ActionButton>
  );
}

export function MergeButton({ keepId, keepName, mergeId, mergeName, redirectTo }: { keepId: string; keepName: string; mergeId: string; mergeName: string; redirectTo?: string }) {
  return (
    <ActionButton
      size="sm"
      variant="outline"
      action={mergeLeads}
      input={{ keepId, mergeId }}
      successMessage="Enquiries merged"
      redirectTo={redirectTo}
      confirm={{
        title: "Merge these enquiries?",
        description: `${mergeName} is merged into ${keepName}. Notes, follow-ups, documents and WhatsApp chats move across, and empty details are filled in. This cannot be undone.`,
        label: "Merge",
      }}
    >
      Keep {keepName}
    </ActionButton>
  );
}
