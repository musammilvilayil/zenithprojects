"use client";

import { ArrowDown, ArrowUp, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { saveTemplate } from "@/actions/abstracts";
import { AbstractPreview } from "@/components/abstracts/preview";
import { Notice } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { isList, SECTION_LABEL, type TemplateSection } from "@/lib/abstracts/sections";

interface Template {
  id: string;
  name: string;
  companyName: string;
  tagline: string;
  footerText: string;
  accentColor: string;
  showLogo: boolean;
  defaultConclusion: string;
  sections: TemplateSection[];
}

const LABELS = { name: "Template name", companyName: "Name at the top", tagline: "Line under the name", footerText: "Footer text" } as const;

export function TemplateEditor({ initial }: { initial: Template }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const set = (change: Partial<Template>) => setDraft({ ...draft, ...change });
  const patch = (index: number, change: Partial<TemplateSection>) => set({ sections: draft.sections.map((section, at) => (at === index ? { ...section, ...change } : section)) });
  const move = (index: number, by: number) => {
    const sections = [...draft.sections];
    sections.splice(index + by, 0, ...sections.splice(index, 1));
    set({ sections });
  };

  async function save() {
    setPending(true);
    const result = await saveTemplate(draft).catch(() => null);
    setPending(false);
    setError(result?.ok ? null : (result?.error ?? "The server could not be reached. Your changes are still here; try again."));
    setFields((result && !result.ok && result.fields) || {});
    if (result?.ok) {
      toast.success("Template saved");
      router.refresh();
    }
  }

  const template: ComponentProps<typeof AbstractPreview>["template"] = { ...draft, tagline: draft.tagline || null, footerText: draft.footerText || null, accentColor: /^#[0-9a-f]{6}$/i.test(draft.accentColor) ? draft.accentColor : "#9A7B1F" };
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        {error && <Notice tone="danger">{error}</Notice>}
        <div className="grid gap-4 rounded-xl border bg-surface p-4 sm:grid-cols-2 sm:p-5">
          {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((key) => (
            <div key={key}>
              <Label htmlFor={`template-${key}`} className="mb-1.5">
                {LABELS[key]}
              </Label>
              <Input id={`template-${key}`} value={draft[key]} aria-invalid={!!fields[key]} onChange={(event) => set({ [key]: event.target.value })} />
              {fields[key] && <p className="mt-1 text-xs text-danger">{fields[key]}</p>}
            </div>
          ))}
          <div>
            <Label htmlFor="template-accent" className="mb-1.5">
              Accent colour
            </Label>
            <div className="flex gap-2">
              <input type="color" aria-label="Pick accent colour" value={template.accentColor} onChange={(event) => set({ accentColor: event.target.value })} className="h-9 w-12 shrink-0 rounded-md border border-input bg-elevated p-1" />
              <Input id="template-accent" value={draft.accentColor} aria-invalid={!!fields.accentColor} onChange={(event) => set({ accentColor: event.target.value })} />
            </div>
            {fields.accentColor && <p className="mt-1 text-xs text-danger">{fields.accentColor}</p>}
          </div>
          <div className="flex items-center gap-2 self-end pb-2">
            <Switch id="template-logo" checked={draft.showLogo} onCheckedChange={(showLogo) => set({ showLogo })} />
            <Label htmlFor="template-logo">Show the logo</Label>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="template-conclusion" className="mb-1.5">
              Conclusion used when the idea has none
            </Label>
            <Textarea id="template-conclusion" rows={3} value={draft.defaultConclusion} onChange={(event) => set({ defaultConclusion: event.target.value })} />
          </div>
        </div>
        <fieldset className="rounded-xl border bg-surface p-4 sm:p-5">
          <legend className="sr-only">Sections</legend>
          <p className="mb-3 text-sm font-semibold">Sections, in order</p>
          {fields.sections && <p className="mb-2 text-xs text-danger">{fields.sections}</p>}
          <ul className="divide-y">
            {draft.sections.map((section, index) => (
              <li key={section.key} className="flex items-center gap-2 py-2">
                <Switch checked={section.enabled} aria-label={`Include ${SECTION_LABEL[section.key]}`} onCheckedChange={(enabled) => patch(index, { enabled })} />
                <Input value={section.heading} aria-label={`Heading for ${SECTION_LABEL[section.key]}`} disabled={!section.enabled} onChange={(event) => patch(index, { heading: event.target.value })} className="h-8" />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${section.heading} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${section.heading} down`} disabled={index === draft.sections.length - 1} onClick={() => move(index, 1)}>
                  <ArrowDown aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </fieldset>
        <Button className="w-fit" onClick={() => void save()} disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />} Save template
        </Button>
      </div>
      <AbstractPreview
        title="Project title appears here"
        template={template}
        sections={draft.sections.filter((section) => section.enabled).map((section) => (isList(section.key) ? { ...section, body: "", items: ["First point from the idea", "Second point from the idea"] } : { ...section, items: [], body: section.key === "conclusion" && draft.defaultConclusion ? draft.defaultConclusion : `The idea's ${SECTION_LABEL[section.key].toLowerCase()} is placed here.` }))}
      />
    </div>
  );
}
