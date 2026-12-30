"use client";

import { createProject, updateProject } from "@/actions/projects";
import { collegeFields, commissionFields, referralFields } from "@/components/crm/fields";
import { AutoForm, type Field, type Values } from "@/components/form/auto-form";
import { AbstractFill, type AbstractFile } from "./abstract-fill";
import { HARDWARE_CATEGORIES, HARDWARE_RULE, options, PRIORITY, PROJECT_CATEGORY, PROJECT_STATUS, PROJECT_TYPE, REFERRAL_SOURCE, type Option } from "@/lib/labels";
import { projectSchema, projectUpdateSchema } from "@/lib/schemas/projects";

export interface ShareDefaults {
  software: string;
  hardware: string;
}

const isNew = (value: unknown) => typeof value === "string" && value.startsWith("new:");
const referred = (values: Values) => values.referralSource === "REFERRAL_PERSON" && !!values.referralId;
const rest = (value: unknown) => {
  const share = Number(String(value ?? "").replace("%", ""));
  return Number.isFinite(share) && share >= 0 && share <= 100 && String(value ?? "").trim() ? `${Math.round((100 - share) * 100) / 100}%` : "the rest";
};

export interface AbstractOptions {
  limitMb: number;
  /** Readable files already attached to the enquiry. */
  files: AbstractFile[];
  /** Read without asking, when the form opens. */
  auto?: AbstractFile;
  /** Choices that came with the enquiry, which the abstract must not change. */
  chosen: string[];
}

export function ProjectForm({ id, defaults, labels, partners, shares, abstract }: { id?: string; defaults: Values; labels?: Record<string, string | null | undefined>; partners: Option[]; shares: ShareDefaults; abstract?: AbstractOptions }) {
  const [first, second] = [partners[0]?.label ?? "Partner 1", partners[1]?.label ?? "Partner 2"];
  const client: Field[] = id
    ? [{ name: "clientId", label: "Client", type: "combo", source: "clients", required: true, full: true }]
    : [
        { name: "client", label: "Client", type: "combo", source: "clients", allowNew: true, required: true, full: true, placeholder: "Choose a client or type a new name" },
        { name: "clientPhone", label: "Client's phone number", type: "tel", show: (values) => isNew(values.client) },
      ];
  // A new project follows the profit rule of its category until someone sets its own.
  const shareFor = (category: unknown, values: Values) => (!id && [shares.software, shares.hardware].includes(String(values.share1)) ? { share1: HARDWARE_CATEGORIES.includes(String(category)) ? shares.hardware : shares.software } : undefined);
  return (
    <AutoForm
      intro={
        abstract &&
        ((form) => (
          <AbstractFill
            {...abstract}
            form={{ ...form, fill: (values, names) => form.fill({ ...values, ...(values.category ? shareFor(values.category, form.getValues()) : {}) }, names) }}
            defaults={defaults}
            leadId={defaults.leadId ? String(defaults.leadId) : undefined}
          />
        ))
      }
      schema={id ? projectUpdateSchema : projectSchema}
      defaults={defaults}
      labels={labels}
      action={id ? updateProject : createProject}
      submitLabel={id ? "Save changes" : defaults.leadId ? "Convert to project" : "Create project"}
      successMessage={id ? "Project updated" : "Project created"}
      redirectTo={(data: { id: string }) => `/projects/${data.id}`}
      groups={[
        {
          title: "Project",
          fields: [
            { name: "name", label: "Project name", required: true, full: true },
            {
              name: "category",
              label: "Category",
              type: "select",
              options: options(PROJECT_CATEGORY),
              onSet: shareFor,
            },
            { name: "projectType", label: "Type", type: "select", options: options(PROJECT_TYPE) },
            { name: "description", label: "Description", type: "textarea", rows: 4 },
          ],
        },
        { title: "Client", fields: [...client, ...collegeFields] },
        {
          title: "Amount",
          fields: [
            { name: "agreed", label: "Agreed amount", type: "money", required: true, hint: "The full price. Payments are recorded separately as they arrive." },
            { name: "quoted", label: "Amount quoted", type: "money" },
          ],
        },
        {
          title: "Referral",
          fields: [
            { ...referralFields[0]!, options: options(REFERRAL_SOURCE) },
            referralFields[1]!,
            ...(id
              ? []
              : [
                  {
                    name: "commissionMode",
                    label: "Commission",
                    type: "select" as const,
                    full: true,
                    show: referred,
                    options: [
                      { value: "DEFAULT", label: "Use their current rate" },
                      { value: "PROJECT", label: "Set a rate only for this project" },
                      { value: "NONE", label: "No commission on this project" },
                    ],
                    hint: "The rate is copied onto this project. Later changes to the person's rate do not affect it.",
                  },
                  ...commissionFields((values) => referred(values) && values.commissionMode === "PROJECT"),
                  {
                    name: "customBasis",
                    label: "Amount the percentage applies to",
                    type: "money" as const,
                    show: (values: Values) => referred(values) && values.commissionMode === "PROJECT" && values.commissionType === "PERCENTAGE" && values.basis === "CUSTOM_AMOUNT",
                  },
                ]),
          ],
          after: id ? () => "A commission already saved with this project is not changed here. Manage it on the Finance tab." : undefined,
        },
        {
          title: "Schedule and status",
          fields: [
            { name: "confirmedOn", label: "Confirmed on", type: "date", required: true },
            { name: "startDate", label: "Start date", type: "date" },
            { name: "deadline", label: "Deadline", type: "date" },
            { name: "presentationDate", label: "Presentation date", type: "date" },
            { name: "status", label: "Status", type: "select", options: options(PROJECT_STATUS) },
            { name: "priority", label: "Priority", type: "select", options: options(PRIORITY) },
            { name: "assignedPartnerIds", label: "Working on it", type: "checks", options: partners },
          ],
        },
        {
          title: "Profit split",
          description: "Used for profit that is not settled yet. Splits already settled never change.",
          fields: [
            { name: "share1", label: `${first}'s share`, type: "percent", required: true, hint: (values) => `${second} gets ${rest(values.share1)}.` },
            { name: "hardwareCostRule", label: "Hardware costs", type: "select", options: options(HARDWARE_RULE) },
            { name: "hardwareShare1", label: `${first}'s part of hardware costs`, type: "percent", show: (values) => values.hardwareCostRule === "SEPARATE_RATIO", hint: (values) => `${second} carries ${rest(values.hardwareShare1)}.` },
          ],
        },
        {
          title: "Links and notes",
          fields: [
            { name: "githubUrl", label: "GitHub link", type: "url" },
            { name: "demoUrl", label: "Demo link", type: "url" },
            { name: "notes", label: "Notes", type: "textarea", rows: 4 },
          ],
        },
      ]}
    />
  );
}
