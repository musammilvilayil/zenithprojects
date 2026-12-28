import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteGenerated } from "@/components/abstracts/actions";
import { GeneratedEditor } from "@/components/abstracts/generated-editor";
import { LinkButton, PageHeader, Tag } from "@/components/common";
import type { GeneratedContent } from "@/lib/abstracts/sections";
import { code, GENERATION_MODE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { remainingDetails } from "@/server/abstracts/service";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Zenith abstract" };

export default async function GeneratedAbstractPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("abstracts.manage");
  const { id } = await params;
  const item = await db.generatedAbstract.findUnique({ where: { id }, include: { template: true, project: { select: { name: true } }, idea: { select: { source: { select: { excludedDetails: true } } } } } });
  if (!item) notFound();
  const content = item.content as unknown as GeneratedContent;
  return (
    <>
      <PageHeader
        title={item.title}
        back={{ href: "/abstracts/generated", label: "Zenith abstracts" }}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{code("generated", item.number)}</span>
            <Tag>{GENERATION_MODE[item.mode]}</Tag>
          </>
        }
      >
        <LinkButton href={`/abstracts/${item.ideaId}`} variant="outline">
          Open idea
        </LinkButton>
        <DeleteGenerated id={id} title={item.title} />
      </PageHeader>
      <GeneratedEditor
        id={id}
        initial={{ title: item.title, status: item.status, projectId: item.projectId ?? "", sections: content.sections }}
        projectName={item.project?.name ?? null}
        leftovers={remainingDetails(item.title, content, item.idea.source?.excludedDetails).map((detail) => detail.value)}
        template={{ companyName: item.template.companyName, tagline: item.template.tagline, footerText: item.template.footerText, accentColor: item.template.accentColor, showLogo: item.template.showLogo }}
      />
    </>
  );
}
