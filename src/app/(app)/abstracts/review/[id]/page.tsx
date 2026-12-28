import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IdeaForm } from "@/components/abstracts/idea-form";
import { ReadAgain } from "@/components/abstracts/upload-abstract";
import { LinkButton, Notice, PageHeader, Panel, TextLink } from "@/components/common";
import { SECTION_LABEL } from "@/lib/abstracts/sections";
import { code } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { findSimilarIdeas, type Draft } from "@/server/abstracts/extract";
import { readExcluded } from "@/server/abstracts/service";
import { ideaDefaults } from "@/server/abstracts/view";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Review abstract" };

export default async function ReviewAbstractPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("abstracts.manage");
  const { id } = await params;
  const source = await db.abstractSourceDocument.findUnique({ where: { id }, include: { document: true, ideas: { select: { id: true, number: true, title: true } } } });
  if (!source) notFound();
  const draft = source.draft as unknown as Draft | null;
  const excluded = readExcluded(source.excludedDetails).items;
  const saved = source.ideas[0];
  const similar = draft && !saved ? await findSimilarIdeas({ title: draft.content.title, abstract: draft.content.abstract, textHash: source.textHash }) : [];
  const flags = Object.entries(draft?.flags ?? {});
  const file = (
    <LinkButton href={`/api/documents/${source.documentId}`} external variant="outline" size="sm">
      Open original
    </LinkButton>
  );
  return (
    <>
      <PageHeader title={saved ? "Uploaded abstract" : "Review what was read"} description={source.document.name} back={{ href: "/abstracts/uploads", label: "Uploads" }}>
        {file}
        {!saved && <ReadAgain documentId={source.documentId} />}
      </PageHeader>
      {source.status === "FAILED" && (
        <Notice tone="danger" className="mb-5" title="This file could not be read" action={<LinkButton href="/abstracts/new" size="sm" variant="outline">Add the idea by hand</LinkButton>}>
          {source.error}
        </Notice>
      )}
      {saved && (
        <Notice className="mb-5">
          Saved to the library as <TextLink href={`/abstracts/${saved.id}`}>{`${code("idea", saved.number)} ${saved.title}`}</TextLink>. The original stays here for reference.
        </Notice>
      )}
      {similar.length > 0 && (
        <Notice tone="warning" className="mb-5" title="You may already have this idea">
          <ul>
            {similar.map((item) => (
              <li key={item.id}>
                <TextLink href={`/abstracts/${item.id}`} className="text-foreground">
                  {item.title}
                </TextLink>{" "}
                ({code("idea", item.number)}). {item.reason}.
              </li>
            ))}
          </ul>
        </Notice>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 lg:order-none">{draft && !saved ? <IdeaForm defaults={ideaDefaults(draft.content, { category: draft.category, sourceId: source.id })} flags={draft.flags} /> : <Panel title="Text in the file"><SourceText text={source.extractedText} open /></Panel>}</div>
        <aside className="flex min-w-0 flex-col gap-5">
          {flags.length > 0 && !saved && (
            <Panel title="Parts to check" description={`Read by ${source.method === "Rules" || !source.method ? "built-in rules" : source.method}`}>
              <ul className="space-y-2 text-sm">
                {flags.map(([key, reason]) => (
                  <li key={key}>
                    <span className="font-medium">{key === "title" ? "Title" : SECTION_LABEL[key as keyof typeof SECTION_LABEL]}</span>
                    <span className="block text-xs text-warning">{reason}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Left out" description="Not saved with the idea, and removed again from every abstract made from it.">
            {excluded.length ? (
              <ul className="space-y-2 text-sm">
                {excluded.map((item, index) => (
                  <li key={index} className="min-w-0">
                    <span className="block text-xs text-faint first-letter:uppercase">{item.kind}</span>
                    <span className="break-words text-muted-foreground">{item.value}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No college or personal details were found. Read the text once to be sure.</p>
            )}
          </Panel>
          {draft && !saved && (
            <Panel title="Text in the file">
              <SourceText text={source.extractedText} />
            </Panel>
          )}
        </aside>
      </div>
    </>
  );
}

function SourceText({ text, open }: { text: string | null; open?: boolean }) {
  if (!text) return <p className="text-sm text-muted-foreground">No text was read.</p>;
  return (
    <details open={open}>
      <summary className="text-sm text-muted-foreground hover:text-foreground">Show the full text</summary>
      <p className="mt-3 max-h-[32rem] overflow-y-auto text-xs leading-relaxed break-words whitespace-pre-line text-muted-foreground">{text}</p>
    </details>
  );
}
