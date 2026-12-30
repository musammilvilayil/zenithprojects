"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sendClientForm, startClientFile } from "@/actions/client-form";
import { AutoForm, newKey, type Values } from "@/components/form/auto-form";
import type { ActionResult } from "@/lib/action-result";
import { today } from "@/lib/dates";
import { acceptList, CLIENT_FILE_EXTENSIONS, CLIENT_FILE_MAX_BYTES } from "@/lib/files";
import type { Option } from "@/lib/labels";
import { clientFormSchema, COLLEGE_TYPES, INTERESTS } from "@/lib/schemas/client-form";
import { formatPhone } from "@/lib/text";

const TYPES: Option[] = [
  { value: "BCA", label: "BCA project" },
  { value: "BTECH", label: "BTech project" },
  { value: "MCA", label: "MCA project" },
  { value: "OTHER", label: "Another college project" },
  { value: "RESEARCH", label: "Research paper" },
  { value: "DOCUMENTATION", label: "Report or documentation only" },
  { value: "PRESENTATION", label: "Presentation only" },
  { value: "SOFTWARE_DEVELOPMENT", label: "Website or app for a business" },
];
const IDEAS: Option[] = [
  { value: "HAS_ABSTRACT", label: "I have an abstract", hint: "Upload it, or paste the text." },
  { value: "HAS_IDEA", label: "I have an idea", hint: "Describe it in your own words." },
  { value: "NEEDS_IDEA", label: "I don't have an idea yet", hint: "Tell us what you like and we will suggest some." },
];

const student = (values: Values) => COLLEGE_TYPES.includes(values.projectType);
const stage = (values: Values, ...stages: string[]) => stages.includes(String(values.idea));
const OFFLINE: ActionResult<never> = { ok: false, code: "UNKNOWN", error: "The file could not be sent. Check your connection and press Send again. What you typed is still here." };

interface Sent {
  name: string;
  phone: string;
  file: string | null;
  needsIdea: boolean;
}

export function ClientForm({ business, colleges }: { business: string; colleges: string[] }) {
  const [uploading, setUploading] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);

  async function send({ file: chosen, ...values }: Values): Promise<ActionResult<null>> {
    const file = values.idea === "HAS_ABSTRACT" && chosen instanceof File ? chosen : null;
    let documentId: string | undefined;
    if (file) {
      setUploading(true);
      try {
        const place = await startClientFile({ name: file.name, size: file.size });
        if (!place.ok) return place.code === "INVALID" ? { ...place, fields: { file: place.error } } : place;
        const { url, headers } = place.data.upload;
        const stored = await fetch(url, { method: "PUT", headers, body: file });
        if (!stored.ok) return OFFLINE;
        documentId = place.data.id;
      } catch {
        return OFFLINE;
      } finally {
        setUploading(false);
      }
    }
    const result = await sendClientForm({ ...values, documentId } as Parameters<typeof sendClientForm>[0]);
    if (result.ok) setSent({ name: String(values.name).trim(), phone: String(values.whatsapp || values.phone), file: file?.name ?? null, needsIdea: values.idea === "NEEDS_IDEA" });
    return result;
  }

  if (sent) return <ThankYou {...sent} business={business} />;
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-balance">Tell us about your project</h1>
      <p className="mt-2 mb-6 text-muted-foreground">
        Fill this in and {business} will contact you on WhatsApp. Only fields marked <span className="text-gold">*</span> are needed.
      </p>
      {/* Larger controls than inside the app: this is mostly filled in on a phone. */}
      <div className="[&_[data-slot=button]]:h-11 [&_[data-slot=input]]:h-11 [&_[role=combobox]]:h-11 [&_[role=group]]:grid [&_[role=group]]:grid-cols-2 [&_[role=group]_label]:min-h-9 [&_select]:h-11">
        <AutoForm
          schema={clientFormSchema}
          action={send}
          submitLabel={uploading ? "Sending your file…" : "Send"}
          noCancel
          defaults={() => ({ key: newKey(), name: "", phone: "", whatsapp: "", email: "", projectType: "", college: "", department: "", course: "", academicYear: "", team: "", idea: "", file: null, title: "", interests: [], details: "", neededBy: "", heardFrom: "" })}
          groups={[
            {
              title: "About you",
              fields: [
                { name: "name", label: "Your name", required: true, full: true, autoComplete: "name" },
                { name: "phone", label: "Phone number", type: "tel", required: true, autoComplete: "tel" },
                { name: "whatsapp", label: "WhatsApp number", type: "tel", hint: "Only if it is a different number." },
                { name: "email", label: "Email", type: "email", full: true, autoComplete: "email" },
              ],
            },
            {
              title: "What you need",
              fields: [
                { name: "projectType", label: "Type of work", type: "select", options: TYPES, emptyOption: "Choose one", required: true, full: true },
                { name: "college", label: "College", type: "combo", options: colleges.map((name) => ({ value: name, label: name })), allowNew: true, placeholder: "Choose your college", hint: "Not in the list? Type its name and add it.", required: true, full: true, show: student },
                { name: "course", label: "Course", placeholder: "BSc Computer Science", full: true, show: (values) => student(values) && !["BCA", "BTECH", "MCA"].includes(String(values.projectType)) },
                { name: "department", label: "Department", placeholder: "Computer Science", show: student },
                { name: "academicYear", label: "Academic year", placeholder: "2026-27", show: student },
                { name: "team", label: "Team members", type: "textarea", rows: 3, hint: "One name on each line.", show: student },
              ],
            },
            {
              title: "Your idea",
              fields: [
                { name: "idea", label: "Do you have a project idea?", type: "choice", options: IDEAS, required: true, full: true },
                { name: "file", label: "Your abstract", type: "file", accept: acceptList(CLIENT_FILE_EXTENSIONS), full: true, hint: `PDF, Word, PowerPoint or a photo, up to ${CLIENT_FILE_MAX_BYTES / 1024 / 1024} MB.`, show: (values) => stage(values, "HAS_ABSTRACT") },
                { name: "interests", label: "What do you like?", type: "checks", options: Object.entries(INTERESTS).map(([value, { label }]) => ({ value, label })), full: true, show: (values) => stage(values, "NEEDS_IDEA") },
                { name: "title", label: "Project title", full: true, hint: "If you have one.", show: (values) => stage(values, "HAS_ABSTRACT", "HAS_IDEA") },
                { name: "details", label: "Your idea", type: "textarea", rows: 5, required: true, placeholder: "What should it do, and who will use it?", show: (values) => stage(values, "HAS_IDEA") },
                { name: "details", label: "Abstract text or anything to add", type: "textarea", rows: 4, show: (values) => stage(values, "HAS_ABSTRACT") },
                { name: "details", label: "Anything we should know?", type: "textarea", rows: 4, placeholder: "Languages you know, or rules from your college", show: (values) => stage(values, "NEEDS_IDEA") },
              ],
            },
            {
              title: "Other details",
              fields: [
                { name: "neededBy", label: "When do you need it?", type: "date", min: today(), full: true },
                { name: "heardFrom", label: "Who told you about us?", placeholder: "A friend, a senior, Instagram", full: true },
              ],
            },
          ]}
        />
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Your details go to {business} and are used to contact you and plan this project.</p>
    </>
  );
}

function ThankYou({ name, phone, file, needsIdea, business }: Sent & { business: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);
  return (
    <section className="rounded-xl border bg-surface p-5 sm:p-6">
      <CircleCheck className="mb-3 size-8 text-success" aria-hidden />
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-balance break-words outline-none">
        Thank you, {name}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {business} has your details{file ? <span className="break-words"> and your file {file}</span> : null}. We will contact you on WhatsApp at <span className="tnum whitespace-nowrap text-foreground">{formatPhone(phone)}</span>
        {needsIdea ? ", with some project ideas" : ""}.
      </p>
      <p className="mt-4 text-sm text-muted-foreground">You can close this page.</p>
    </section>
  );
}
