import "server-only";
import { toDay, today, type Day } from "@/lib/dates";
import type { Paise } from "@/lib/money";
import type { ProjectStatus } from "@/generated/prisma/client";
import { db } from "../db";
import { getBook } from "./book";
import { indexBook, projectPosition } from "./engine";

export interface Receivable {
  id: string;
  name: string;
  client: string;
  phone: string | null;
  status: ProjectStatus;
  deadline: Date | null;
  agreed: Paise;
  collected: Paise;
  outstanding: Paise;
  /** Planned instalments past their date that payments do not cover yet. */
  overdue: Paise;
  lastPaid: Day | null;
}

/** Every project with money still to come. Overdue instalments first, then the nearest deadline. */
export async function getReceivables(): Promise<Receivable[]> {
  const book = await getBook();
  const positions = new Map([...book.projects.keys()].map((id) => [id, projectPosition(book, id)]));
  const ids = [...positions].filter(([, item]) => item.outstanding > 0n).map(([id]) => id);
  const projects = await db.project.findMany({ where: { id: { in: ids } }, include: { client: { select: { name: true, phone: true, whatsapp: true } }, installments: { where: { dueOn: { not: null } }, select: { amountPaise: true, dueOn: true } } } });
  const now = today();
  const { payments } = indexBook(book);
  return projects
    .map((project): Receivable => {
      const { agreed, outstanding, costs } = positions.get(project.id)!;
      const expected = project.installments.filter((item) => toDay(item.dueOn!) < now).reduce((total, item) => total + item.amountPaise, 0n);
      const late = expected - costs.collected;
      const days = (payments.get(project.id) ?? []).filter((item) => item.amount > 0n).map((item) => item.day).sort();
      return {
        id: project.id,
        name: project.name,
        client: project.client.name,
        phone: project.client.phone ?? project.client.whatsapp,
        status: project.status,
        deadline: project.deadline,
        agreed,
        collected: costs.collected,
        outstanding,
        overdue: late <= 0n ? 0n : late > outstanding ? outstanding : late,
        lastPaid: days.at(-1) ?? null,
      };
    })
    .sort((a, b) => Number(b.overdue > 0n) - Number(a.overdue > 0n) || (a.deadline?.getTime() ?? Infinity) - (b.deadline?.getTime() ?? Infinity));
}
