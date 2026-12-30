"use client";

import { useState } from "react";
import { convertLead } from "@/actions/projects";
import { TextLink } from "@/components/common";
import { newKey, type Values } from "@/components/form/auto-form";
import { FormDialog } from "@/components/form/dialogs";
import { Button } from "@/components/ui/button";
import { today } from "@/lib/dates";
import { options, PAYMENT_METHOD, PROJECT_CATEGORY, PROJECT_TYPE } from "@/lib/labels";
import { PROJECT_STAGES, STAGE, type ProjectStage } from "@/lib/pipeline";
import { convertLeadSchema } from "@/lib/schemas/projects";
import type { ConvertLead } from "@/server/projects/view";

const paying = (values: Values) => values.stage === "ADVANCE" || (values.stage !== "CONFIRMED" && !!values.received);

/** The short way from enquiry to project: only what the enquiry cannot know. */
export function ConvertDialog({ lead, stage = "CONFIRMED", onClose }: { lead: ConvertLead; stage?: ProjectStage; onClose: () => void }) {
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Convert to project"
      description={`${lead.code} ${lead.clientName}. The college, notes, files and history come along.`}
      schema={convertLeadSchema}
      action={convertLead}
      defaults={() => ({ leadId: lead.id, name: lead.name, client: lead.client, category: lead.category, projectType: lead.projectType, agreed: lead.agreed, deadline: lead.deadline, stage, received: "", paidOn: today(), method: "UPI", idempotencyKey: newKey() })}
      labels={{ [lead.client]: lead.clientLabel }}
      groups={[
        {
          fields: [
            { name: "name", label: "Project name", required: true, full: true },
            { name: "client", label: "Client", type: "combo", source: "clients", allowNew: true, required: true, full: true },
            { name: "projectType", label: "Type", type: "select", options: options(PROJECT_TYPE) },
            { name: "category", label: "Category", type: "select", options: options(PROJECT_CATEGORY) },
            { name: "agreed", label: "Agreed amount", type: "money", required: true },
            { name: "deadline", label: "Deadline", type: "date" },
            { name: "stage", label: "Put it in", type: "select", options: PROJECT_STAGES.map((value) => ({ value, label: STAGE[value] })), full: true },
            { name: "received", label: "Advance received", type: "money", required: true, show: (values) => values.stage === "ADVANCE" },
            { name: "received", label: "Received so far", type: "money", show: (values) => values.stage === "WORK" || values.stage === "HANDED_OVER" },
            { name: "paidOn", label: "Received on", type: "date", required: true, show: paying },
            { name: "method", label: "Method", type: "select", options: options(PAYMENT_METHOD), show: paying },
          ],
        },
      ]}
      submitLabel="Create project"
      successMessage="Project created"
    >
      <p className="text-sm text-muted-foreground">
        To read the abstract, or to set the split, commission or referral, <TextLink href={`/projects/new?lead=${lead.id}`}>open the full form</TextLink>.
      </p>
    </FormDialog>
  );
}

export function ConvertButton({ lead }: { lead: ConvertLead }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" aria-label={`Convert the enquiry from ${lead.clientName}`} onClick={() => setOpen(true)}>
        Convert
      </Button>
      {open && <ConvertDialog lead={lead} onClose={() => setOpen(false)} />}
    </>
  );
}
