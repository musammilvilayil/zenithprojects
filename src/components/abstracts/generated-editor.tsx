"use client";

import { ArrowDown, ArrowUp, FileDown, LoaderCircle, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { updateGenerated } from "@/actions/abstracts";
import { AbstractPreview } from "@/components/abstracts/preview";
import { Notice } from "@/components/common";
import { NativeSelect } from "@/components/filters";
import { Combobox } from "@/components/form/combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isList, type GeneratedSection } from "@/lib/abstracts/sections";
import { GENERATED_STATUS, options } from "@/lib/labels";

interface Draft {
  title: string;
  status: string;
  projectId: string;
  sections: { key: GeneratedSection["key"]; heading: string; body: string; items: string }[];
}

const toLines = (value: string) => value.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-•*–]|\d+[.)])\s+/, "").trim()).filter(Boolean);

/** Edit on the left, the finished page on the right. Export always uses the saved version. */
export function GeneratedEditor({ id, initial, projectName, template, leftovers }: { id: string; initial: Omit<Draft, "sections"> & { sections: GeneratedSection[] }; projectName: string | null; template: ComponentProps<typeof AbstractPreview>["template"]; leftovers: string[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState<Draft>(() => ({ ...initial, sections: initial.sections.map((section) => ({ ...section, items: section.items.join("\n") })) }));
  const [draft, setDraft] = useState(saved);
  const [pending, setPending] = useState<"save" | "pdf" | "docx" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (index: number, change: Partial<Draft["sections"][number]>) => setDraft({ ...draft, sections: draft.sections.map((section, at) => (at === index ? { ...section, ...change } : section)) });
  const move = (index: number, by: number) => {
    const sections = [...draft.sections];
    sections.splice(index + by, 0, ...sections.splice(index, 1));
    setDraft({ ...draft, sections });
  };

  async function save(): Promise<boolean> {
    setPending("save");
    const result = await updateGenerated({ id, ...draft, status: draft.status as "DRAFT" }).catch(() => null);
    setPending(null);
    if (!result?.ok) {
      setError(result?.error ?? "The server could not be reached. Your changes are still here; try again.");
      return false;
    }
    setError(null);
    setSaved(draft);
    router.refresh();
    return true;
  }

  async function download(format: "pdf" | "docx", allow = false) {
    if (dirty && !(await save())) return;
    setPending(format);
    try {
      const response = await fetch(`/api/abstracts/${id}/export?format=${format}${allow ? "&allow=1" : ""}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "The file could not be made. Try again.");
        return;
      }
      const name = /filename\*=UTF-8''([^;]+)/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement("a"), { href: url, download: name ? decodeURIComponent(name) : `abstract.${format}` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setError(null);
      toast.success(format === "pdf" ? "PDF downloaded" : "Word file downloaded");
    } catch {
      setError("The server could not be reached. Try again.");
    } finally {
      setPending(null);
    }
  }

  const blocked = leftovers.length > 0 && !dirty;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="sticky top-14 z-20 -mx-1 flex flex-wrap items-center gap-2 bg-background/95 px-1 py-2">
          <Button onClick={() => void save()} disabled={!dirty || !!pending}>
            {pending === "save" && <LoaderCircle className="animate-spin" aria-hidden />} {dirty ? "Save changes" : "Saved"}
          </Button>
          <Button variant="outline" onClick={() => void download("pdf")} disabled={!!pending || blocked}>
            {pending === "pdf" ? <LoaderCircle className="animate-spin" aria-hidden /> : <FileDown aria-hidden />} PDF
          </Button>
          <Button variant="outline" onClick={() => void download("docx")} disabled={!!pending || blocked}>
            {pending === "docx" ? <LoaderCircle className="animate-spin" aria-hidden /> : <FileDown aria-hidden />} Word
          </Button>
          <NativeSelect aria-label="Status" value={draft.status} onChange={(status) => setDraft({ ...draft, status })} options={options(GENERATED_STATUS)} className="ml-auto" />
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
        {blocked && (
          <Notice
            tone="warning"
            title="College or personal details are still in the text"
            action={
              <>
                <Button size="sm" variant="outline" onClick={() => void download("pdf", true)}>
                  Export PDF anyway
                </Button>
                <Button size="sm" variant="outline" onClick={() => void download("docx", true)}>
                  Export Word anyway
                </Button>
              </>
            }
          >
            Take these out and save: {leftovers.join("; ")}.
          </Notice>
        )}
        <div className="grid gap-4 rounded-xl border bg-surface p-4 sm:grid-cols-2 sm:p-5">
          <div className="sm:col-span-2">
            <Label htmlFor="abstract-title" className="mb-1.5">
              Title
            </Label>
            <Input id="abstract-title" value={draft.title} maxLength={250} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-1.5">Project</Label>
            <Combobox aria-label="Project" source="projects" value={draft.projectId} currentLabel={projectName ?? undefined} placeholder="Not linked to a project" onChange={(projectId) => setDraft({ ...draft, projectId })} />
          </div>
        </div>
        {draft.sections.map((section, index) => (
          <div key={section.key} className="rounded-xl border bg-surface p-4 sm:p-5">
            <div className="mb-2 flex items-center gap-1">
              <Input aria-label="Section heading" value={section.heading} maxLength={80} onChange={(event) => patch(index, { heading: event.target.value })} className="mr-auto h-8 max-w-72 font-medium" />
              <Button variant="ghost" size="icon-sm" aria-label={`Move ${section.heading} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                <ArrowUp aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Move ${section.heading} down`} disabled={index === draft.sections.length - 1} onClick={() => move(index, 1)}>
                <ArrowDown aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${section.heading}`} onClick={() => setDraft({ ...draft, sections: draft.sections.filter((_, at) => at !== index) })}>
                <Trash2 aria-hidden />
              </Button>
            </div>
            {isList(section.key) ? (
              <>
                <Textarea aria-label={section.heading} value={section.items} rows={Math.min(12, Math.max(4, section.items.split("\n").length + 1))} onChange={(event) => patch(index, { items: event.target.value })} />
                <p className="mt-1.5 text-xs text-faint">One per line.</p>
              </>
            ) : (
              <Textarea aria-label={section.heading} value={section.body} rows={7} onChange={(event) => patch(index, { body: event.target.value })} />
            )}
          </div>
        ))}
      </div>
      <div className="min-w-0 xl:sticky xl:top-16 xl:max-h-[calc(100dvh-5rem)] xl:overflow-y-auto">
        <AbstractPreview title={draft.title} template={template} sections={draft.sections.map((section) => ({ ...section, items: isList(section.key) ? toLines(section.items) : [] }))} />
      </div>
    </div>
  );
}
