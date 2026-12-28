import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { ExpenseForm } from "@/components/finance/dialogs";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "Record expense" };

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.record");
  const params = await searchParams;
  const [partners, project] = await Promise.all([partnerOptions(), params.project ? db.project.findUnique({ where: { id: params.project }, select: { id: true, name: true } }) : null]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Record expense" description="You can attach the receipt after saving." back={{ href: "/expenses", label: "Expenses" }} />
      <ExpenseForm project={project} partners={partners} />
    </div>
  );
}
