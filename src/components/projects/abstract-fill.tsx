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

type Found = keyof ProjectFill["values"];
interface Target {
  from: Found;
  /** The field in this form, when it has another name. */
  to?: string;
  label: string;
}
const SHARED: Target[] = [
  { from: "college", label: "College" },
  { from: "department", label: "Department" },
  { from: "course", label: "Course" },
  { from: "academicYear", label: "Academic year" },
  { from: "category", label: "Category" },
  { from: "projectType", label: "Type" },
  { from: "notes", label: "Notes" },
];
const FORMS: Record<"project" | "enquiry", { targets: Target[]; about: string }> = {
  project: {
    targets: [{ from: "name", label: "Project name" }, { from: "description", label: "Description" }, { from: "client", label: "Client" }, { from: "clientPhone", label: "Phone number" }, ...SHARED],
    about: "The title, description, college, department, course, year and student names are read from the file. The file is kept with the project.",
  },
  enquiry: {
    targets: [{ from: "student", to: "clientName", label: "Client name" }, { from: "clientPhone", to: "phone", label: "Phone number" }, { from: "email", label: "Email" }, { from: "name", to: "projectTitle", label: "Project title" }, { from: "description", to: "requirements", label: "Requirements" }, ...SHARED],
    about: "The student, college, department, course, year, title and description are read from the file. Then add what it does not say. The file is kept with the enquiry.",
  },
};
/** Text is added below what is already written. */
const ADDED: Found[] = ["description", "notes"];
/** These can start with a value, and the starting one counts as empty. */
const PRESET: Found[] = ["category", "projectType"];
/** The first student in the list is only a guess at who the client is. */
const GUESS: Found[] = ["client", "student"];

/** Reads the student's abstract and fills in what the form does not have yet. Nothing a person entered is replaced. */
export function AbstractFill({ target = "project", form, defaults, chosen = [], leadId, files = [], auto, limitMb }: { target?: keyof typeof FORMS; form: FormHandle; defaults: Values; chosen?: string[]; leadId?: string; files?: AbstractFile[]; auto?: AbstractFile; limitMb: number }) {
  const { targets, about } = FORMS[target];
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
    if (target === "enquiry" && !current.ideaStage) next.ideaStage = "HAS_ABSTRACT";
    for (const { from, to, label } of targets) {
      const name = to ?? from;
      let found = values[from];
      const now = String(current[name] ?? "");
      const ours = last.current[name] as string | undefined;
      // A department belongs to its college, so it only counts when the college in the form is the same one.
      const college = String(next.college ?? current.college ?? "");
      if (from === "department" && (!college || (values.college && college !== values.college))) found = null;
      delete last.current[name];
      if (ADDED.includes(from)) {
        const own = ours && now.endsWith(ours) ? now.slice(0, -ours.length).trimEnd() : now;
        const add = found && !own.includes(found) ? found : null;
        if (add) {
          last.current[name] = add;
          filled.push(label);
        }
        next[name] = [own, add].filter(Boolean).join("\n\n");
        continue;
      }
      const free = !now || now === ours || (PRESET.includes(from) && now === defaults[name] && !chosen.includes(name));
      if (found && free) {
        next[name] = found;
        last.current[name] = found;
        filled.push(label);
      } else if (!found && ours && now === ours) next[name] = PRESET.includes(from) ? defaults[name] : "";
      else if (found && now !== found && !GUESS.includes(from)) kept.push(label);
    }
    // Without a new client there is no box for the phone number.
    if (target === "project" && !String(next.client ?? current.client ?? "").startsWith("new:")) {
      delete next.clientPhone;
      const at = filled.indexOf("Phone number");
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
    <Panel title="Fill in from the abstract" description={about}>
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
