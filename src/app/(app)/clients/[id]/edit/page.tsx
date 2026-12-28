import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common";
import { ClientForm } from "@/components/crm/people-forms";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Edit client" };

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("crm.manage");
  const { id } = await params;
  const client = await db.client.findUnique({ where: { id }, include: { college: true, department: true } });
  if (!client) notFound();
  const text = (value: string | null) => value ?? "";
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${client.name}`} back={{ href: `/clients/${id}`, label: "Back to client" }} />
      <ClientForm
        id={id}
        labels={{ ...(client.college ? { [client.college.id]: client.college.name } : {}), ...(client.department ? { [client.department.id]: client.department.name } : {}) }}
        defaults={{
          name: client.name,
          phone: text(client.phone),
          whatsapp: text(client.whatsapp),
          email: text(client.email),
          address: text(client.address),
          college: text(client.collegeId),
          department: text(client.departmentId),
          course: text(client.course),
          academicYear: text(client.academicYear),
          notes: text(client.notes),
        }}
      />
    </div>
  );
}
