"use client";

import { createLead, updateLead } from "@/actions/crm";
import { collegeFields, referralFields } from "@/components/crm/fields";
import { AutoForm, type Values } from "@/components/form/auto-form";
import { AbstractFill } from "@/components/projects/abstract-fill";
import { IDEA_STAGE, LEAD_STATUS, options, PROJECT_CATEGORY, PROJECT_TYPE, REFERRAL_SOURCE, type Option } from "@/lib/labels";
import { leadSchema } from "@/lib/schemas/crm";

/** A new enquiry can start from the student's abstract, when `limitMb` is given. */
export function LeadForm({ id, defaults, labels, partners, conversationId, limitMb }: { id?: string; defaults: Values; labels?: Record<string, string | null | undefined>; partners: Option[]; conversationId?: string; limitMb?: number }) {
  return (
    <AutoForm
      intro={limitMb ? (form) => <AbstractFill target="enquiry" form={form} defaults={defaults} limitMb={limitMb} /> : undefined}
      schema={leadSchema}
      defaults={defaults}
      labels={labels}
      action={(input) => (id ? updateLead({ ...input, id }) : createLead({ ...input, conversationId }))}
      submitLabel={id ? "Save changes" : "Save enquiry"}
      successMessage={id ? "Enquiry updated" : "Enquiry saved"}
      redirectTo={(data: { id: string }) => `/enquiries/${data.id}`}
      groups={[
        {
          title: "Who is asking",
          fields: [
            { name: "clientName", label: "Client name", required: true, full: true },
            { name: "phone", label: "Phone number", type: "tel", hint: "Add a phone, WhatsApp number or email." },
            { name: "whatsapp", label: "WhatsApp number", type: "tel", hint: "Leave empty if it is the same." },
            { name: "email", label: "Email", type: "email" },
            { name: "clientId", label: "Existing client record", type: "combo", source: "clients", placeholder: "Not linked", hint: "Choose one if they have worked with you before." },
            ...collegeFields,
          ],
        },
        {
          title: "What they need",
          fields: [
            { name: "category", label: "Project category", type: "select", options: options(PROJECT_CATEGORY), emptyOption: "Not decided" },
            { name: "projectType", label: "Project type", type: "select", options: options(PROJECT_TYPE), emptyOption: "Not decided" },
            { name: "projectTitle", label: "Project title", full: true },
            { name: "requirements", label: "Requirements", type: "textarea", rows: 5 },
            { name: "ideaStage", label: "Project idea", type: "select", options: options(IDEA_STAGE), emptyOption: "Not asked" },
            { name: "neededBy", label: "Needed by", type: "date" },
            { name: "budget", label: "Their budget", type: "money" },
            { name: "quoted", label: "Amount quoted", type: "money" },
          ],
        },
        {
          title: "Source and follow-up",
          fields: [
            { ...referralFields[0]!, options: options(REFERRAL_SOURCE) },
            referralFields[1]!,
            { name: "enquiryDate", label: "Enquiry date", type: "date", required: true },
            { name: "assignedPartnerId", label: "Handled by", type: "select", options: partners, emptyOption: "Nobody yet" },
            // Later follow-ups are added on the enquiry page, where the history is kept.
            ...(id ? [] : [{ name: "followUpDate", label: "Follow up on", type: "date" as const }]),
            { name: "status", label: "Status", type: "select", options: options(LEAD_STATUS).filter((item) => item.value !== "CONFIRMED" || defaults.status === "CONFIRMED") },
            { name: "notes", label: "Notes", type: "textarea", rows: 3 },
          ],
        },
      ]}
    />
  );
}
