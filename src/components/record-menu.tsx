"use client";

import { Archive, ArchiveRestore, Ellipsis, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ActionResult } from "@/lib/action-result";

type Runner<Input> = (input: Input) => Promise<ActionResult<unknown>>;

/** Archive and delete, with a confirmation for each. Records with linked history can only be archived. */
export function RecordMenu({ id, name, archived, archive, remove, backTo, archiveWord = "Archive", restoreWord = "Restore", archiveNote, removeNote = "This removes the record for good. It only works when nothing else is linked to it." }: {
  id: string;
  name: string;
  archived: boolean;
  archive: Runner<{ id: string; archived: boolean }>;
  remove?: Runner<{ id: string }>;
  backTo: string;
  archiveWord?: string;
  restoreWord?: string;
  archiveNote: string;
  removeNote?: string;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"archive" | "delete" | null>(null);
  const [pending, setPending] = useState(false);

  async function run(work: Promise<ActionResult<unknown>>, done: string, leave: boolean) {
    setPending(true);
    const result = await work.catch(() => null);
    setPending(false);
    setDialog(null);
    if (!result?.ok) return toast.error(result?.error ?? "The server could not be reached. Try again.", { duration: 8000 });
    toast.success(done);
    if (leave) router.push(backTo);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label={`More actions for ${name}`}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {archived ? (
            <DropdownMenuItem onSelect={() => void run(archive({ id, archived: false }), `${name} restored`, false)}>
              <ArchiveRestore aria-hidden /> {restoreWord}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => setDialog("archive")}>
              <Archive aria-hidden /> {archiveWord}
            </DropdownMenuItem>
          )}
          {remove && (
            <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
              <Trash2 aria-hidden /> Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={!!dialog} onOpenChange={(open) => !open && setDialog(null)}>
        <AlertDialogContent className="bg-surface">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dialog === "delete" ? "Delete" : archiveWord} {name}?
            </AlertDialogTitle>
            <AlertDialogDescription>{dialog === "delete" ? removeNote : archiveNote}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            {dialog === "delete" ? (
              <Button variant="destructive" disabled={pending} onClick={() => void run(remove!({ id }), `${name} deleted`, true)}>
                Delete
              </Button>
            ) : (
              <Button disabled={pending} onClick={() => void run(archive({ id, archived: true }), `${name}: done`, false)}>
                {archiveWord}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
