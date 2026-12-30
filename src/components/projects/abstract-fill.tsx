"use client";

import { FileText, LoaderCircle } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { readAbstractForProject } from "@/actions/projects";
import { Notice, Panel } from "@/components/common";
import type { FormHandle, Values } from "@/components/form/auto-form";
import { Button } from "@/components/ui/button";
import { UploadArea } from "@/components/upload";
import type { ProjectFill } from "@/server/abstracts/project-details";

export interface AbstractFile {
  id: string;
  name: string;
}

const LABEL: Record<keyof ProjectFill["values"], string> = {
  name: "Project name",
  description: "Description",
  category: "Category",
  projectType: "Type",
  client: "Client",
  clientPhone: "Phone number",
  college: "College",
  department: "Department",
  course: "Course",
  academicYear: "Academic year",
  notes: "Notes",
};
/** Text is added below what is already written. */
const ADDED: string[] = ["description", "notes"];
/** These always have a value, so the starting one counts as empty. */
const PRESET: string[] = ["category", "projectType"];

/** Reads the student's abstract and fills in what the form does not have yet. Nothing a person entered is replaced. */
export function AbstractFill({ form, defaults, chosen, leadId, files, auto, limitMb }: { form: FormHandle; defaults: Values; chosen: string[]; leadId?: string; files: AbstractFile[]; auto?: AbstractFile; limitMb: number }) {
  const [reading, setReading] = useState<string | null>(auto?.name ?? null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ file: string; filled: string[]; kept: string[] } | null>(null);
  // What the last file put in, so choosing another file replaces that and nothing else.
  const last = useRef<Values>({});

  function apply({ values, labels, file, documentId }: ProjectFill) {
    const current = form.getValues();
    const next: Values = { abstractId: documentId };
    const filled: string[] = [];
    const kept: string[] = [];
    for (const [name, label] of Object.entries(LABEL) as [keyof ProjectFill["values"], string][]) {
      let found = values[name];
      const now = String(current[name] ?? "");
      const ours = last.current[name] as string | undefined;
      // A department belongs to its college, so it only counts when the college in the form is the same one.
      const college = String(next.college ?? current.college ?? "");
      if (name === "department" && (!college || (values.college && college !== values.college))) found = null;
      delete last.current[name];
      if (ADDED.includes(name)) {
        const own = ours && now.endsWith(ours) ? now.slice(0, -ours.length).trimEnd() : now;
        const add = found && !own.includes(found) ? found : null;
        if (add) {
          last.current[name] = add;
          filled.push(label);
        }
        next[name] = [own, add].filter(Boolean).join("\n\n");
        continue;
      }
      const free = !now || now === ours || (PRESET.includes(name) && now === defaults[name] && !chosen.includes(name));
      if (found && free) {
        next[name] = found;
        last.current[name] = found;
        filled.push(label);
      } else if (!found && ours && now === ours) next[name] = PRESET.includes(name) ? defaults[name] : "";
      else if (found && now !== found && name !== "client") kept.push(label);
    }
    // Without a new client there is no box for the phone number.
    if (!String(next.client ?? current.client ?? "").startsWith("new:")) {
      delete next.clientPhone;
      const at = filled.indexOf(LABEL.clientPhone);
      if (at !== -1) filled.splice(at, 1);
    }
    form.fill(next, labels);
    setDone({ file, filled, kept });
  }

  async function load(file: AbstractFile) {
    const result = await readAbstractForProject({ documentId: file.id }).catch(() => null);
    setReading(null);
    if (result?.ok) apply(result.data);
    else setError(`${file.name}: ${result?.error ?? "The server could not be reached. Try again."} You can still fill in the form by hand.`);
  }
  function read(file: AbstractFile) {
    setReading(file.name);
    setError(null);
    return load(file);
  }
  const start = useEffectEvent(() => auto && void load(auto));
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, []);

  return (
    <Panel title="Fill in from the abstract" description="The title, description, college, department, course, year and student names are read from the file. The file is kept with the project.">
      {files.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">With this enquiry:</span>
          {files.map((file) => (
            <Button key={file.id} type="button" variant="outline" size="sm" disabled={!!reading} onClick={() => void read(file)} className="max-w-full">
              <FileText aria-hidden /> <span className="truncate">Use {file.name}</span>
            </Button>
          ))}
        </div>
      )}
      <UploadArea purpose="abstract" links={leadId ? { leadId } : {}} label="Upload the abstract" hint={`PDF, DOCX or TXT, up to ${limitMb} MB. You can also drop it here.`} onUploaded={read} />
      <div aria-live="polite" className="mt-3 empty:hidden">
        {reading && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Reading {reading}…
          </p>
        )}
        {done && !reading && !error && (
          <Notice title={done.filled.length ? `Filled in from ${done.file}` : `Nothing new was found in ${done.file}`}>
            {done.filled.length > 0 && <p>{done.filled.join(", ")}. Check them before you save.</p>}
            {done.kept.length > 0 && <p>The abstract says something else for: {done.kept.join(", ")}. What was already entered was kept.</p>}
          </Notice>
        )}
      </div>
      {error && !reading && (
        <Notice tone="danger" className="mt-3">
          {error}
        </Notice>
      )}
    </Panel>
  );
}
