import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { CollegeForm } from "@/components/crm/people-forms";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "New college" };

export default async function NewCollegePage() {
  await requireUser("crm.manage");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New college" back={{ href: "/colleges", label: "Colleges" }} />
      <CollegeForm defaults={{ name: "", location: "", address: "", contactName: "", contactPhone: "", contactEmail: "", departments: "", notes: "" }} />
    </div>
  );
}
