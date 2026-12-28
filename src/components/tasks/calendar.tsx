import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { LinkButton } from "@/components/common";
import { cn } from "@/lib/cn";
import { addDays, addMonths, endOfMonth, formatDay, formatMonth, fromDay, monthKey, startOfMonth, startOfWeek, toDay, today, type Day } from "@/lib/dates";
import { CLOSED_PROJECT_STATUSES } from "@/lib/labels";
import { db } from "@/server/db";
import type { Search } from "@/server/list";

interface Entry {
  id: string;
  kind: "Deadline" | "Presentation" | "Milestone" | "Task" | "Follow-up";
  title: string;
  href: string;
  done: boolean;
}

const MARKS: Record<Entry["kind"], string> = { Deadline: "bg-danger", Presentation: "bg-gold", Milestone: "bg-info", Task: "bg-muted-foreground", "Follow-up": "bg-success" };
const SHOWN = 4;

/** One month of due tasks, project deadlines, presentations, milestones and follow-ups. */
export async function TaskCalendar({ month, partnerId, projectId, params }: { month?: string; partnerId?: string; projectId?: string; params: Search }) {
  const now = today();
  const first = startOfMonth(month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? `${month}-01` : now);
  const last = endOfMonth(first);
  const start = startOfWeek(first);
  const end = addDays(startOfWeek(last), 6);
  const range = { gte: fromDay(start), lte: fromDay(end) };
  const mine = partnerId && partnerId !== "none" ? partnerId : undefined;
  const live = { archivedAt: null, status: { not: "CANCELLED" as const }, ...(projectId ? { id: projectId } : {}), ...(mine ? { allocations: { some: { partnerId: mine, assigned: true } } } : {}) };
  const [tasks, projects, milestones, followUps] = await Promise.all([
    db.projectTask.findMany({ where: { dueDate: range, ...(partnerId === "none" ? { assigneeId: null } : mine ? { assigneeId: mine } : {}), ...(projectId ? { projectId } : { OR: [{ projectId: null }, { project: { archivedAt: null, status: { not: "CANCELLED" } } }] }) }, select: { id: true, title: true, dueDate: true, status: true } }),
    db.project.findMany({ where: { ...live, OR: [{ deadline: range }, { presentationDate: range }] }, select: { id: true, name: true, status: true, deadline: true, presentationDate: true } }),
    db.milestone.findMany({ where: { dueDate: range, project: live }, select: { id: true, title: true, dueDate: true, completedAt: true, projectId: true } }),
    projectId ? [] : db.followUp.findMany({ where: { dueOn: range, lead: { mergedIntoId: null, archivedAt: null }, ...(mine ? { partnerId: mine } : {}) }, select: { id: true, dueOn: true, doneAt: true, lead: { select: { id: true, clientName: true } } } }),
  ]);
  const days = new Map<Day, Entry[]>();
  const add = (date: Date | null, entry: Entry) => {
    if (!date) return;
    const day = toDay(date);
    days.set(day, [...(days.get(day) ?? []), entry]);
  };
  for (const item of projects) {
    const done = (CLOSED_PROJECT_STATUSES as readonly string[]).includes(item.status);
    add(item.deadline, { id: `d${item.id}`, kind: "Deadline", title: item.name, href: `/projects/${item.id}`, done });
    add(item.presentationDate, { id: `p${item.id}`, kind: "Presentation", title: item.name, href: `/projects/${item.id}`, done: done || item.status === "PRESENTED" });
  }
  for (const item of milestones) add(item.dueDate, { id: item.id, kind: "Milestone", title: item.title, href: `/projects/${item.projectId}`, done: !!item.completedAt });
  for (const item of tasks) add(item.dueDate, { id: item.id, kind: "Task", title: item.title, href: `/tasks/${item.id}`, done: item.status === "COMPLETED" });
  for (const item of followUps) add(item.dueOn, { id: item.id, kind: "Follow-up", title: item.lead.clientName, href: `/enquiries/${item.lead.id}`, done: !!item.doneAt });

  const grid: Day[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) grid.push(day);
  const link = (target: string) => `/tasks?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => !!entry[1])), view: "calendar", month: target })}`;
  const listed = grid.filter((day) => day >= first && day <= last && days.has(day));

  return (
    <section aria-label={formatMonth(monthKey(first))}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-semibold">{formatMonth(monthKey(first))}</h2>
        <LinkButton href={link(monthKey(addMonths(first, -1)))} variant="outline" size="icon" aria-label="Previous month">
          <ChevronLeft aria-hidden />
        </LinkButton>
        <LinkButton href={link(monthKey(now))} variant="outline">
          This month
        </LinkButton>
        <LinkButton href={link(monthKey(addMonths(first, 1)))} variant="outline" size="icon" aria-label="Next month">
          <ChevronRight aria-hidden />
        </LinkButton>
      </div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {Object.entries(MARKS).map(([kind, mark]) => (
          <li key={kind} className="flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", mark)} aria-hidden /> {kind}
          </li>
        ))}
      </ul>

      <div className="hidden overflow-hidden rounded-xl border bg-surface md:block">
        <div className="grid grid-cols-7 border-b text-xs text-muted-foreground">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => (
            <span key={name} className="px-2.5 py-2">
              {name}
            </span>
          ))}
        </div>
        <ol className="grid grid-cols-7">
          {grid.map((day, index) => {
            const entries = days.get(day) ?? [];
            return (
              <li key={day} className={cn("min-h-28 min-w-0 border-b p-1.5", index % 7 !== 6 && "border-r", index >= grid.length - 7 && "border-b-0", (day < first || day > last) && "bg-background/60 text-faint")}>
                <time dateTime={day} className={cn("tnum mb-1 inline-flex size-6 items-center justify-center rounded-full text-xs", day === now && "bg-gold font-semibold text-primary-foreground")}>
                  {Number(day.slice(8))}
                </time>
                <ul className="space-y-0.5">
                  {entries.slice(0, SHOWN).map((entry) => (
                    <li key={entry.id}>
                      <EntryLink entry={entry} />
                    </li>
                  ))}
                  {entries.length > SHOWN && (
                    <li>
                      <details>
                        <summary className="px-1 text-xs text-muted-foreground hover:text-foreground">{entries.length - SHOWN} more</summary>
                        {entries.slice(SHOWN).map((entry) => (
                          <EntryLink key={entry.id} entry={entry} />
                        ))}
                      </details>
                    </li>
                  )}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>

      <ol className="divide-y rounded-xl border bg-surface md:hidden">
        {listed.map((day) => (
          <li key={day} className="px-4 py-3">
            <time dateTime={day} className={cn("text-xs font-medium", day === now ? "text-gold" : "text-muted-foreground")}>
              {formatDay(day, "long")}
            </time>
            <ul className="mt-1.5 space-y-1">
              {days.get(day)!.map((entry) => (
                <li key={entry.id}>
                  <EntryLink entry={entry} />
                </li>
              ))}
            </ul>
          </li>
        ))}
        {!listed.length && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing scheduled this month.</li>}
      </ol>
    </section>
  );
}

function EntryLink({ entry }: { entry: Entry }) {
  return (
    <Link href={entry.href} title={`${entry.kind}: ${entry.title}`} className={cn("flex items-center gap-1.5 rounded px-1 py-0.5 text-sm hover:bg-hover md:text-xs", entry.done && "text-faint line-through")}>
      <span className={cn("size-1.5 shrink-0 rounded-full", MARKS[entry.kind], entry.done && "opacity-40")} aria-hidden />
      <span className="sr-only">{entry.kind}: </span>
      <span className="truncate">{entry.title}</span>
    </Link>
  );
}
