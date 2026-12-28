import type { Metadata } from "next";
import { IndianRupee, Plus } from "lucide-react";
import { EmptyState, LinkButton, Money, PageHeader, TextLink } from "@/components/common";
import { DataTable, RowActions } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import { ReverseDialog } from "@/components/finance/dialogs";
import { FinanceTabs } from "@/components/finance/tabs";
import type { Prisma } from "@/generated/prisma/client";
import { dateFilter, formatDay, resolveRange } from "@/lib/dates";
import { code, options, parseCode, PAYMENT_METHOD, PAYMENT_TYPE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.view");
  const params = await searchParams;
  const q = params.q?.trim();
  const number = q ? parseCode("payment", q) : null;
  const method = oneOf(params.method, PAYMENT_METHOD);
  const type = oneOf(params.type, PAYMENT_TYPE);
  const where: Prisma.PaymentWhereInput = {
    ...(params.range ? { paidOn: dateFilter(resolveRange(params, "all")) } : {}),
    ...(method ? { method } : {}),
    ...(type ? { type } : {}),
    ...(params.project ? { projectId: params.project } : {}),
    ...(q ? { OR: [{ reference: contains(q) }, { project: { name: contains(q) } }, { client: { name: contains(q) } }, ...(number ? [{ number }] : [])] } : {}),
  };
  const [total, net, project] = await Promise.all([db.payment.count({ where }), db.payment.aggregate({ where, _sum: { amountPaise: true } }), params.project ? db.project.findUnique({ where: { id: params.project }, select: { name: true } }) : null]);
  const { page, pages, skip, take } = readPage(params, total);
  const payments = await db.payment.findMany({ where, orderBy: [{ paidOn: "desc" }, { number: "desc" }], skip, take, include: { project: { select: { id: true, number: true, name: true } }, client: { select: { name: true } }, reversal: { select: { id: true } } } });
  const filtered = Object.keys(params).some((key) => key !== "page");
  return (
    <>
      <PageHeader title="Finance" description="Money received from clients.">
        <LinkButton href="/finance/payments/new">
          <Plus aria-hidden /> Record payment
        </LinkButton>
      </PageHeader>
      <FinanceTabs active="payments" />
      <Filters
        search="Search project, client or reference"
        range
        filters={[
          { name: "method", label: "Method", options: options(PAYMENT_METHOD) },
          { name: "type", label: "Type", options: options(PAYMENT_TYPE) },
          { name: "project", label: "Project", source: "projects", current: project?.name },
        ]}
      />
      {total > 0 && (
        <p className="mb-3 text-sm text-muted-foreground">
          <Money value={net._sum.amountPaise ?? 0n} className="font-semibold text-foreground" /> received, after refunds and reversals.
        </p>
      )}
      <DataTable
        caption="Payments"
        rows={payments}
        rowKey={(row) => row.id}
        muted={(row) => !!row.reversal || !!row.reversalOfId}
        empty={
          filtered ? (
            <EmptyState icon={IndianRupee} title="No payments match these filters" />
          ) : (
            <EmptyState icon={IndianRupee} title="No payments recorded yet" action={<LinkButton href="/finance/payments/new"><Plus aria-hidden /> Record payment</LinkButton>}>
              Record each instalment as it arrives. Balances and profit update by themselves.
            </EmptyState>
          )
        }
        columns={[
          { key: "project", header: "Project", mobile: "title", cell: (row) => <TextLink href={`/projects/${row.project.id}?tab=finance`}>{row.project.name}</TextLink> },
          { key: "code", header: "Payment", cell: (row) => <span className="text-muted-foreground">{code("payment", row.number)}</span> },
          { key: "client", header: "Client", cell: (row) => row.client.name },
          { key: "date", header: "Date", cell: (row) => formatDay(row.paidOn) },
          { key: "type", header: "Type", cell: (row) => row.label ?? PAYMENT_TYPE[row.type] },
          { key: "method", header: "Method", cell: (row) => [PAYMENT_METHOD[row.method], row.reference].filter(Boolean).join(", ") },
          { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} signed /> },
          { key: "actions", header: "Actions", align: "right", cell: (row) => <RowActions>{row.reversalOfId ? "Reversal" : row.reversal ? "Reversed" : <ReverseDialog kind="payment" id={row.id} what={code("payment", row.number)} />}</RowActions> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "payment" : "payments"} />
    </>
  );
}
