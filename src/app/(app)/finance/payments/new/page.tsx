import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { PaymentForm } from "@/components/finance/dialogs";
import { toRupeeInput } from "@/lib/money";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "Record payment" };

export default async function NewPaymentPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.record");
  const params = await searchParams;
  const project = params.project ? await db.project.findUnique({ where: { id: params.project }, select: { id: true, name: true } }) : null;
  const position = project && projectPosition(await loadBook(db, [project.id]), project.id);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Record payment" description="Money already received from a client." back={{ href: "/finance/payments", label: "Payments" }} />
      <PaymentForm project={project} amount={position && position.outstanding > 0n ? toRupeeInput(position.outstanding) : ""} type={position && position.costs.collected > 0n ? "SECOND_INSTALLMENT" : "ADVANCE"} />
    </div>
  );
}
