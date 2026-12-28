"use client";

import { saveClient, saveCollege, saveReferral } from "@/actions/crm";
import { collegeFields, commissionFields } from "@/components/crm/fields";
import { AutoForm, type Values } from "@/components/form/auto-form";
import { options, REFERRAL_STATUS, REFERRAL_TYPE } from "@/lib/labels";
import { clientSchema, collegeSchema, referralSchema } from "@/lib/schemas/crm";

interface Props {
  id?: string;
  defaults: Values;
  labels?: Record<string, string | null | undefined>;
}

export function ClientForm({ id, defaults, labels }: Props) {
  return (
    <AutoForm
      schema={clientSchema}
      defaults={defaults}
      labels={labels}
      action={(input) => saveClient({ ...input, id })}
      submitLabel={id ? "Save changes" : "Save client"}
      successMessage="Client saved"
      redirectTo={(data: { id: string }) => `/clients/${data.id}`}
      groups={[
        {
          title: "Contact details",
          fields: [
            { name: "name", label: "Client name", required: true, full: true },
            { name: "phone", label: "Phone number", type: "tel" },
            { name: "whatsapp", label: "WhatsApp number", type: "tel", hint: "Leave empty if it is the same." },
            { name: "email", label: "Email", type: "email" },
            { name: "address", label: "Address" },
          ],
        },
        { title: "College and course", description: "Leave these empty for business clients.", fields: collegeFields },
        { fields: [{ name: "notes", label: "Notes", type: "textarea" }] },
      ]}
    />
  );
}

export function CollegeForm({ id, defaults }: Props) {
  return (
    <AutoForm
      schema={collegeSchema}
      defaults={defaults}
      action={(input) => saveCollege({ ...input, id })}
      submitLabel={id ? "Save changes" : "Save college"}
      successMessage="College saved"
      redirectTo={(data: { id: string }) => `/colleges/${data.id}`}
      groups={[
        {
          title: "College",
          fields: [
            { name: "name", label: "College name", required: true, full: true },
            { name: "location", label: "Location", placeholder: "Kollam, Kerala" },
            { name: "address", label: "Address" },
            { name: "departments", label: "Departments", type: "textarea", rows: 4, hint: "One per line, or separated by commas." },
          ],
        },
        {
          title: "Contact at the college",
          fields: [
            { name: "contactName", label: "Name", full: true },
            { name: "contactPhone", label: "Phone number", type: "tel" },
            { name: "contactEmail", label: "Email", type: "email" },
            { name: "notes", label: "Notes", type: "textarea" },
          ],
        },
      ]}
    />
  );
}

export function ReferralForm({ id, defaults, labels }: Props) {
  return (
    <AutoForm
      schema={referralSchema}
      defaults={defaults}
      labels={labels}
      action={(input) => saveReferral({ ...input, id })}
      submitLabel={id ? "Save changes" : "Save referral person"}
      successMessage="Referral person saved"
      redirectTo={(data: { id: string }) => `/referrals/${data.id}`}
      groups={[
        {
          title: "Person",
          fields: [
            { name: "name", label: "Name", required: true, full: true },
            { name: "phone", label: "Phone number", type: "tel", hint: "WhatsApp messages from this number are recognised as theirs." },
            { name: "email", label: "Email", type: "email" },
            { name: "type", label: "Type", type: "select", options: options(REFERRAL_TYPE) },
            { name: "college", label: "College", type: "combo", source: "colleges", allowNew: true, placeholder: "None" },
            { name: "status", label: "Status", type: "select", options: options(REFERRAL_STATUS) },
          ],
        },
        {
          title: "Commission for new projects",
          description: id ? "A change here applies only to projects confirmed from now on. Projects already confirmed keep the rate they were saved with." : "Copied onto each project when it is confirmed.",
          fields: commissionFields(),
        },
        { fields: [{ name: "notes", label: "Notes", type: "textarea" }] },
      ]}
    />
  );
}
