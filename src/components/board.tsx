"use client";

import { MoveRight } from "lucide-react";
import { startTransition, useOptimistic, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/cn";

export interface BoardColumn {
  key: string;
  label: string;
}

export interface BoardCard {
  id: string;
  column: string;
  name: string;
  body: ReactNode;
}

/** Columns of cards. Drag with a mouse, or use each card's Move menu with a keyboard or on a phone. */
export function Board({ columns, cards, move, more }: {
  columns: BoardColumn[];
  cards: BoardCard[];
  move: (input: { id: string; status: never }) => Promise<ActionResult<unknown>>;
  /** Cards that did not fit, by column. */
  more?: Record<string, { count: number; href: string }>;
}) {
  const [shown, place] = useOptimistic(cards, (current, change: { id: string; column: string }) => current.map((card) => (card.id === change.id ? { ...card, column: change.column } : card)));
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  function moveTo(id: string, column: string) {
    if (shown.find((card) => card.id === id)?.column === column) return;
    startTransition(async () => {
      place({ id, column });
      try {
        const result = await move({ id, status: column as never });
        if (!result.ok) toast.error(result.error);
      } catch {
        toast.error("The server could not be reached, so nothing was moved.");
      }
    });
  }

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="flex min-w-max items-start gap-3">
        {columns.map((column) => {
          const items = shown.filter((card) => card.column === column.key);
          const extra = more?.[column.key];
          return (
            <section
              key={column.key}
              aria-label={column.label}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(column.key);
              }}
              onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && setOver(null)}
              onDrop={(event) => {
                event.preventDefault();
                setOver(null);
                const id = event.dataTransfer.getData("text/plain");
                if (id) moveTo(id, column.key);
              }}
              className={cn("w-68 rounded-xl border bg-surface/60 p-2 transition-colors", over === column.key && dragging && "border-gold/60 bg-gold-soft/40")}
            >
              <h3 className="flex items-center justify-between px-2 pt-1 pb-2 text-sm font-medium">
                {column.label}
                <span className="tnum text-xs text-faint">{items.length + (extra?.count ?? 0)}</span>
              </h3>
              <ul className="flex min-h-16 flex-col gap-2">
                {items.map((card) => (
                  <li
                    key={card.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", card.id);
                      event.dataTransfer.effectAllowed = "move";
                      setDragging(card.id);
                    }}
                    onDragEnd={() => (setDragging(null), setOver(null))}
                    className={cn("group relative cursor-grab rounded-lg border bg-elevated p-3 active:cursor-grabbing", dragging === card.id && "opacity-50")}
                  >
                    {card.body}
                    <DropdownMenu>
                      <DropdownMenuTrigger aria-label={`Move ${card.name}`} className="absolute top-2 right-2 z-10 rounded p-1 text-faint hover:bg-hover hover:text-foreground">
                        <MoveRight className="size-3.5" aria-hidden />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Move to</DropdownMenuLabel>
                        {columns
                          .filter((target) => target.key !== card.column)
                          .map((target) => (
                            <DropdownMenuItem key={target.key} onSelect={() => moveTo(card.id, target.key)}>
                              {target.label}
                            </DropdownMenuItem>
                          ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                ))}
              </ul>
              {extra && extra.count > 0 && (
                <a href={extra.href} className="mt-2 block px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
                  {extra.count} more in the table
                </a>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
