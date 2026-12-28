import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IdeaForm } from "@/components/abstracts/idea-form";
import { PageHeader } from "@/components/common";
import type { ReviewFlags } from "@/lib/abstracts/sections";
import { requireUser } from "@/server/auth/session";
import { ideaDefaults } from "@/server/abstracts/view";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Edit idea" };

export default async function EditIdeaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("abstracts.manage");
  const { id } = await params;
  const idea = await db.abstract.findUnique({ where: { id } });
  if (!idea) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Edit idea" back={{ href: `/abstracts/${id}`, label: "Back to idea" }} />
      <IdeaForm id={id} defaults={ideaDefaults(idea, idea)} flags={(idea.reviewFlags ?? {}) as ReviewFlags} />
    </div>
  );
}
