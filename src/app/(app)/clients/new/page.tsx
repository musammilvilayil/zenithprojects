import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { ClientForm } from "@/components/crm/people-forms";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "New client" };

export default async function NewClientPage() {
  await requireUser("crm.manage");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New client" back={{ href: "/clients", label: "Clients" }} />
      <ClientForm defaults={{ name: "", phone: "", whatsapp: "", email: "", address: "", college: "", department: "", course: "", academicYear: "", notes: "" }} />
    </div>
  );
}
