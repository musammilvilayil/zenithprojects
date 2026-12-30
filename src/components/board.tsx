"use client";

import { DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { MoveRight } from "lucide-react";
import { startTransition, useId, useOptimistic, useState, type ReactNode, type SyntheticEvent } from "react";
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
  /** The row this card belongs to, on a board with lanes. */
  lane?: string;
}

/** A row of the board with its own set of columns, such as one college. */
export interface BoardLane {
  key: string;
  name: string;
  title: ReactNode;
  note?: ReactNode;
}

export interface BoardViewProps<Card extends BoardCard> {
  columns: BoardColumn[];
  cards: Card[];
  lanes?: BoardLane[];
  /** Cards that did not fit, by column. */
  more?: Record<string, { count: number; href: string }>;
  onMove: (card: Card, column: string) => void;
  /** Why a card cannot go to a column, or null when it can. */
  refuse?: (card: Card, column: string) => string | null;
  footer?: (card: Card) => ReactNode;
}

// Moves are announced by the message that follows them, and the Move menu is the way to do them without a pointer.
const quiet: Announcements = { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined };

/**
 * Columns of cards. Drag with a mouse, hold and drag on a touch screen,
 * or use each card's Move menu, which also works with a keyboard.
 */
export function BoardView<Card extends BoardCard>({ columns, cards, lanes, more, onMove, refuse, footer }: BoardViewProps<Card>) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }));
  const active = cards.find((card) => card.id === dragging);

  function moveTo(card: Card, column: string): boolean {
    if (card.column === column) return false;
    const reason = refuse?.(card, column);
    if (reason) toast.error(reason);
    else onMove(card, column);
    return !reason;
  }

  function drop({ active: source, over }: DragEndEvent) {
    const card = cards.find((item) => item.id === source.id);
    const column = over?.data.current?.column as string | undefined;
    setMoved(!!card && !!column && moveTo(card, column));
    setDragging(null);
  }

  const row = (lane?: BoardLane) => (
    <div className={cn("grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3", columns.length <= 5 && "xl:auto-cols-fr")}>
      {columns.map((column) => {
        const items = cards.filter((card) => card.column === column.key && (!lane || card.lane === lane.key));
        const extra = lane ? undefined : more?.[column.key];
        return (
          <Column
            key={column.key}
            id={`${lane?.key ?? ""}|${column.key}`}
            column={column}
            name={lane ? `${lane.name}: ${column.label}` : column.label}
            count={items.length + (extra?.count ?? 0)}
            away={!!active && !!lane && active.lane !== lane.key}
            refused={!!active && active.column !== column.key && !!refuse?.(active, column.key)}
          >
            <ul className="flex min-h-14 flex-col gap-2">
              {items.map((card) => (
                <Item key={card.id} card={card} footer={footer?.(card)} targets={columns.filter((target) => target.key !== card.column && !refuse?.(card, target.key))} onMove={(target) => moveTo(card, target)} />
              ))}
            </ul>
            {extra && extra.count > 0 && (
              <a href={extra.href} className="mt-2 block px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
                {extra.count} more in the table
              </a>
            )}
          </Column>
        );
      })}
    </div>
  );
  const scroller = "-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8";

  return (
    <DndContext id={useId()} sensors={sensors} collisionDetection={pointerWithin} accessibility={{ announcements: quiet }} onDragStart={({ active: source }) => setDragging(String(source.id))} onDragCancel={() => (setMoved(false), setDragging(null))} onDragEnd={drop}>
      {lanes ? (
        <div className="space-y-6">
          {lanes.map((lane) => (
            <section key={lane.key} aria-label={lane.name} className={cn("transition-opacity", active && active.lane !== lane.key && "opacity-40")}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="min-w-0 text-sm font-semibold break-words">{lane.title}</h2>
                {lane.note && <p className="text-xs text-muted-foreground">{lane.note}</p>}
              </div>
              <div className={scroller}>{row(lane)}</div>
            </section>
          ))}
        </div>
      ) : (
        <div className={scroller}>{row()}</div>
      )}
      {/* A card that moved is already in its new column. One that did not glides back. */}
      <DragOverlay dropAnimation={moved ? null : undefined}>
        {active && <div className="rotate-2 cursor-grabbing rounded-lg border border-gold/60 bg-elevated p-3 shadow-2xl motion-reduce:rotate-0">{active.body}</div>}
      </DragOverlay>
    </DndContext>
  );
}

function Column({ id, column, name, count, away, refused, children }: { id: string; column: BoardColumn; name: string; count: number; away: boolean; refused: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { column: column.key }, disabled: away });
  return (
    <section ref={setNodeRef} aria-label={name} className={cn("min-w-0 rounded-xl border bg-surface/60 p-2 transition-colors", isOver && !refused && "border-gold/60 bg-gold-soft/40", refused && !away && "opacity-50", isOver && refused && "border-danger/50")}>
      <h3 className="flex items-center justify-between gap-2 px-2 pt-1 pb-2 text-sm font-medium">
        {column.label}
        <span className="tnum text-xs text-faint">{count}</span>
      </h3>
      {children}
    </section>
  );
}

const stop = (event: SyntheticEvent) => event.stopPropagation();

function Item({ card, targets, footer, onMove }: { card: BoardCard; targets: BoardColumn[]; footer?: ReactNode; onMove: (column: string) => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: card.id });
  return (
    <li ref={setNodeRef} {...listeners} className={cn("relative cursor-grab touch-manipulation rounded-lg border bg-elevated p-3 transition-colors select-none [-webkit-touch-callout:none] hover:border-input", isDragging && "opacity-40")}>
      {card.body}
      {/* A press on a button or in its menu is never the start of a drag. */}
      <div onMouseDown={stop} onTouchStart={stop}>
        {footer}
        {targets.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={`Move ${card.name}`} className="absolute top-2 right-2 z-10 rounded p-1 text-faint hover:bg-hover hover:text-foreground pointer-coarse:p-2">
              <MoveRight className="size-3.5" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Move to</DropdownMenuLabel>
              {targets.map((target) => (
                <DropdownMenuItem key={target.key} onSelect={() => onMove(target.key)}>
                  {target.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </li>
  );
}

/** A board where every column is a status and one server action sets it. */
export function Board({ move, cards, ...props }: Pick<BoardViewProps<BoardCard>, "columns" | "cards" | "more"> & { move: (input: { id: string; status: never }) => Promise<ActionResult<unknown>> }) {
  const [shown, place] = useOptimistic(cards, (current, change: { id: string; column: string }) => current.map((card) => (card.id === change.id ? { ...card, column: change.column } : card)));
  return (
    <BoardView
      {...props}
      cards={shown}
      onMove={({ id }, column) =>
        startTransition(async () => {
          place({ id, column });
          try {
            const result = await move({ id, status: column as never });
            if (!result.ok) toast.error(result.error);
          } catch {
            toast.error("The server could not be reached, so nothing was moved.");
          }
        })
      }
    />
  );
}
