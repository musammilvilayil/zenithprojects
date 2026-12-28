"use client";

import { Archive, ArchiveRestore, Download, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { archiveDocument, deleteDocument, updateDocument } from "@/actions/documents";
import { FormDialog } from "@/components/form/dialogs";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DOCUMENT_CATEGORY, options } from "@/lib/labels";
import { documentSchema } from "@/lib/schemas/documents";

export interface DocumentInfo {
  id: string;
  name: string;
  category: string;
  notes: string | null;
  archived: boolean;
  project: { id: string; name: string } | null;
  client: { id: string; name: string } | null;
}

export function DocumentActions({ document }: { document: DocumentInfo }) {
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const [pending, setPending] = useState(false);
  const { id, name, project, client } = document;

  async function run(work: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setPending(true);
    const result = await work().catch(() => ({ ok: false, error: "The server could not be reached. Try again." }));
    setPending(false);
    setDialog(null);
    if (result.ok) toast.success(done);
    else toast.error(result.error);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <a href={`/api/documents/${id}?download`}>
              <Download aria-hidden /> Download
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            <Pencil aria-hidden /> Edit details
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run(() => archiveDocument({ id, archived: !document.archived }), document.archived ? "Document restored" : "Document archived")}>
            {document.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />} {document.archived ? "Restore" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
            <Trash2 aria-hidden /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === "edit" && (
        <FormDialog
          open
          onOpenChange={() => setDialog(null)}
          title="Edit document"
          schema={documentSchema}
          action={updateDocument}
          defaults={{ id, name, category: document.category, projectId: project?.id ?? "", clientId: client?.id ?? "", notes: document.notes ?? "" }}
          labels={{ ...(project ? { [project.id]: project.name } : {}), ...(client ? { [client.id]: client.name } : {}) }}
          submitLabel="Save changes"
          successMessage="Document updated"
          groups={[
            {
              fields: [
                { name: "name", label: "Name", required: true, full: true },
                { name: "category", label: "Category", type: "select", options: options(DOCUMENT_CATEGORY) },
                { name: "projectId", label: "Project", type: "combo", source: "projects", placeholder: "None" },
                { name: "clientId", label: "Client", type: "combo", source: "clients", placeholder: "None" },
                { name: "notes", label: "Notes", type: "textarea", rows: 3 },
              ],
            },
          ]}
        />
      )}
      <AlertDialog open={dialog === "delete"} onOpenChange={(open) => !open && setDialog(null)}>
        <AlertDialogContent className="bg-surface">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>The file is removed from storage and cannot be brought back. Archive it instead if you may need it later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={pending} onClick={() => void run(() => deleteDocument({ id }), "Document deleted")}>
              Delete file
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
