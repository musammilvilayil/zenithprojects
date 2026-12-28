import type { Metadata } from "next";
import { IdeaForm } from "@/components/abstracts/idea-form";
import { PageHeader } from "@/components/common";
import { requireUser } from "@/server/auth/session";
import { ideaDefaults } from "@/server/abstracts/view";

export const metadata: Metadata = { title: "New idea" };

export default async function NewIdeaPage() {
  await requireUser("abstracts.manage");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New idea" back={{ href: "/abstracts", label: "Abstract Manager" }} />
      <IdeaForm defaults={ideaDefaults({}, { status: "APPROVED" })} />
    </div>
  );
}
