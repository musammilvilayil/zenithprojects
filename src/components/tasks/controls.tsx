"use client";

import { Trash2 } from "lucide-react";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { addChecklistItem, addTaskComment, deleteChecklistItem, deleteTask, toggleChecklistItem } from "@/actions/projects";
import { AutoForm } from "@/components/form/auto-form";
import { ActionButton } from "@/components/form/dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { commentSchema } from "@/lib/schemas/projects";

type Item = { id: string; text: string; done: boolean };

export function Checklist({ taskId, items }: { taskId: string; items: Item[] }) {
  const [shown, change] = useOptimistic(items, (current, next: { id: string; done?: boolean; removed?: boolean }) => current.filter((item) => !(next.removed && item.id === next.id)).map((item) => (item.id === next.id ? { ...item, done: next.done ?? item.done } : item)));
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const run = (work: () => Promise<{ ok: boolean; error?: string }>, before?: () => void, after?: () => void) =>
    startTransition(async () => {
      before?.();
      const result = await work().catch(() => ({ ok: false, error: "The server could not be reached, so nothing was changed." }));
      if (result.ok) after?.();
      else toast.error(result.error);
    });

  return (
    <div className="flex flex-col gap-3">
      {shown.length > 0 && (
        <ul className="divide-y">
          {shown.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-1.5">
              <Checkbox id={item.id} checked={item.done} onCheckedChange={(checked) => run(() => toggleChecklistItem({ id: item.id, done: checked === true }), () => change({ id: item.id, done: checked === true }))} />
              <label htmlFor={item.id} className={cn("min-w-0 flex-1 text-sm break-words", item.done && "text-faint line-through")}>
                {item.text}
              </label>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.text}`} onClick={() => run(() => deleteChecklistItem({ id: item.id }), () => change({ id: item.id, removed: true }))}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          run(() => addChecklistItem({ taskId, text }), undefined, () => {
            setText("");
            input.current?.focus();
          });
        }}
      >
        <Input ref={input} value={text} onChange={(event) => setText(event.target.value)} maxLength={300} aria-label="New checklist item" placeholder="Add a step" />
        <Button type="submit" variant="outline" disabled={pending || !text.trim()}>
          Add
        </Button>
      </form>
    </div>
  );
}

export function CommentForm({ taskId }: { taskId: string }) {
  const [round, setRound] = useState(0);
  return <AutoForm key={round} compact schema={commentSchema} action={addTaskComment} defaults={{ taskId, body: "" }} submitLabel="Add comment" onSuccess={() => setRound(round + 1)} groups={[{ fields: [{ name: "body", label: "New comment", type: "textarea", rows: 3 }] }]} />;
}

export function DeleteTaskButton({ id, title, subtasks, backTo }: { id: string; title: string; subtasks: number; backTo: string }) {
  return (
    <ActionButton
      variant="outline"
      action={deleteTask}
      input={{ id }}
      successMessage="Task deleted"
      redirectTo={backTo}
      confirm={{ title: `Delete ${title}?`, description: subtasks ? `Its ${subtasks} subtasks, checklist and comments are deleted too. This cannot be undone.` : "Its checklist and comments are deleted too. This cannot be undone.", label: "Delete task", destructive: true }}
    >
      <Trash2 aria-hidden /> Delete
    </ActionButton>
  );
}
