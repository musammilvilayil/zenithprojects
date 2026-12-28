import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common";
import { CollegeForm } from "@/components/crm/people-forms";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Edit college" };

export default async function EditCollegePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("crm.manage");
  const { id } = await params;
  const college = await db.college.findUnique({ where: { id }, include: { departments: { orderBy: { name: "asc" } } } });
  if (!college) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${college.name}`} back={{ href: `/colleges/${id}`, label: "Back to college" }} />
      <CollegeForm
        id={id}
        defaults={{
          name: college.name,
          location: college.location ?? "",
          address: college.address ?? "",
          contactName: college.contactName ?? "",
          contactPhone: college.contactPhone ?? "",
          contactEmail: college.contactEmail ?? "",
          departments: college.departments.map((item) => item.name).join("\n"),
          notes: college.notes ?? "",
        }}
      />
    </div>
  );
}
