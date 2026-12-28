import type { Metadata } from "next";
import { Pencil } from "lucide-react";
import { notFound } from "next/navigation";
import { deleteIdea, setIdeaStatus } from "@/actions/abstracts";
import { ApproveIdea, GenerateDialog } from "@/components/abstracts/actions";
import { IdeaMenu } from "@/components/abstracts/idea-menu";
import { Details, EmptyState, LinkButton, Notice, PageHeader, Panel, Tag, TextLink } from "@/components/common";
import { LIST_FIELDS, SECTION_LABEL, type ListField, type ReviewFlags, type SectionKey } from "@/lib/abstracts/sections";
import { formatDay, today } from "@/lib/dates";
import { ABSTRACT_STATUS, ABSTRACT_STATUS_TONE, code, DIFFICULTY, GENERATED_STATUS, GENERATION_MODE, PROJECT_CATEGORY } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { ensureDefaultTemplate } from "@/server/abstracts/template";
import { getIntegration, missingFields } from "@/server/integrations/store";

export const metadata: Metadata = { title: "Idea" };

const ORDER: SectionKey[] = ["problemStatement", "abstract", "introduction", "objectives", "proposedSystem", "methodology", "modules", "features", "technologies", "expectedOutcomes", "conclusion", "references"];

export default async function IdeaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("abstracts.manage");
  const { id } = await params;
  await ensureDefaultTemplate(db);
  const [idea, templates, ai] = await Promise.all([
    db.abstract.findUnique({ where: { id }, include: { createdBy: { select: { name: true } }, source: { select: { id: true, document: { select: { name: true } } } }, generated: { orderBy: { number: "desc" }, include: { project: { select: { id: true, name: true } }, client: { select: { name: true } }, createdBy: { select: { name: true } } } } } }),
    db.abstractTemplate.findMany({ orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
    getIntegration("ai"),
  ]);
  if (!idea) notFound();
  const flags = Object.entries((idea.reviewFlags ?? {}) as ReviewFlags);
  const list = (key: SectionKey): key is ListField => (LIST_FIELDS as readonly string[]).includes(key);
  return (
    <>
      <PageHeader
        title={idea.title}
        back={{ href: "/abstracts", label: "Abstract Manager" }}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{code("idea", idea.number)}</span>
            <Tag tone={ABSTRACT_STATUS_TONE[idea.status]}>{ABSTRACT_STATUS[idea.status]}</Tag>
            {idea.tags.map((tag) => (
              <TextLink key={tag} href={`/abstracts?tag=${encodeURIComponent(tag)}`} className="no-underline">
                <Tag>{tag}</Tag>
              </TextLink>
            ))}
          </>
        }
      >
        {idea.status === "NEEDS_REVIEW" && <ApproveIdea id={id} />}
        <LinkButton href={`/abstracts/${id}/edit`} variant="outline">
          <Pencil aria-hidden /> Edit
        </LinkButton>
        <GenerateDialog ideaId={id} templates={templates.map((item) => ({ value: item.id, label: item.name }))} aiReady={!missingFields("ai", ai).length} />
        <IdeaMenu id={id} name={idea.title} archived={idea.status === "ARCHIVED"} setStatus={setIdeaStatus} remove={idea.generated.length ? undefined : deleteIdea} />
      </PageHeader>
      {flags.length > 0 && (
        <Notice tone="warning" className="mb-5" title="Some parts were not clear in the source">
          {flags.map(([key, reason]) => `${key === "title" ? "Title" : SECTION_LABEL[key as SectionKey]}: ${reason}`).join(" ")}
        </Notice>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel>
          <div className="space-y-6">
            {ORDER.map((key) => {
              const value = idea[key];
              if (!value?.length) return null;
              return (
                <section key={key}>
                  <h2 className="mb-1.5 text-sm font-semibold">{SECTION_LABEL[key]}</h2>
                  {list(key) ? (
                    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground marker:text-faint">
                      {idea[key].map((item, index) => (
                        <li key={index} className="break-words">
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-line text-muted-foreground">{value as string}</p>
                  )}
                </section>
              );
            })}
            {ORDER.every((key) => !idea[key]?.length) && <EmptyState title="Only a title so far">Edit the idea to add its content.</EmptyState>}
          </div>
        </Panel>
        <aside className="flex min-w-0 flex-col gap-5">
          <Panel title="Details">
            <Details
              items={[
                { label: "Category", value: PROJECT_CATEGORY[idea.category] },
                { label: "Difficulty", value: DIFFICULTY[idea.difficulty] },
                { label: "Added", value: `${formatDay(today(idea.createdAt))} by ${idea.createdBy.name}` },
                { label: "Source", value: idea.source ? <TextLink href={`/abstracts/review/${idea.source.id}`}>{idea.source.document.name}</TextLink> : "Added by hand" },
              ]}
            />
          </Panel>
          <Panel title="Used for">
            {idea.generated.length ? (
              <ul className="divide-y">
                {idea.generated.map((item) => (
                  <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    <TextLink href={`/abstracts/generated/${item.id}`} className="text-sm">
                      {item.title}
                    </TextLink>
                    <p className="text-xs text-muted-foreground">
                      {GENERATION_MODE[item.mode]}, {GENERATED_STATUS[item.status].toLowerCase()}, {formatDay(today(item.createdAt))}
                    </p>
                    {item.project && (
                      <p className="text-xs text-muted-foreground">
                        For {item.project.name}
                        {item.client && `, ${item.client.name}`}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No Zenith abstract has been made from this idea yet.</p>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
