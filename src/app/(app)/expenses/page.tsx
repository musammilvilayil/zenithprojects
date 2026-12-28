import type { Metadata } from "next";
import { Plus, ReceiptText } from "lucide-react";
import { EmptyState, LinkButton, Money, PageHeader, Stat } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import { FinanceTabs } from "@/components/finance/tabs";
import type { Prisma } from "@/generated/prisma/client";
import { dateFilter, formatDay, resolveRange } from "@/lib/dates";
import { code, EXPENSE_CATEGORY, options, parseCode } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { contains, oneOf, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.view");
  const params = await searchParams;
  const q = params.q?.trim();
  const number = q ? parseCode("expense", q) : null;
  const category = oneOf(params.category, EXPENSE_CATEGORY);
  const where: Prisma.ExpenseWhereInput = {
    ...(params.range ? { spentOn: dateFilter(resolveRange(params, "all")) } : {}),
    ...(category ? { category } : {}),
    ...(params.kind === "general" ? { projectId: null } : params.kind === "project" ? { projectId: { not: null } } : {}),
    ...(params.project ? { projectId: params.project } : {}),
    ...(params.paid === "business" ? { paidByPartnerId: null } : params.paid ? { paidByPartnerId: params.paid } : {}),
    ...(q ? { OR: [{ description: contains(q) }, { reference: contains(q) }, { project: { name: contains(q) } }, ...(number ? [{ number }] : [])] } : {}),
  };
  const amount = async (extra: Prisma.ExpenseWhereInput) => (await db.expense.aggregate({ where: { AND: [where, extra] }, _sum: { amountPaise: true } }))._sum.amountPaise ?? 0n;
  const [total, onProjects, general, personal, project, partners] = await Promise.all([
    db.expense.count({ where }),
    amount({ projectId: { not: null } }),
    amount({ projectId: null }),
    amount({ paidByPartnerId: { not: null } }),
    params.project ? db.project.findUnique({ where: { id: params.project }, select: { name: true } }) : null,
    partnerOptions(),
  ]);
  const { page, pages, skip, take } = readPage(params, total);
  const expenses = await db.expense.findMany({ where, orderBy: [{ spentOn: "desc" }, { number: "desc" }], skip, take, include: { project: { select: { name: true } }, paidByPartner: { select: { name: true } }, reversal: { select: { id: true } }, _count: { select: { receipts: true } } } });
  const filtered = Object.keys(params).some((key) => key !== "page");
  return (
    <>
      <PageHeader title="Finance" description="What was spent on projects, and on running the business.">
        <LinkButton href="/expenses/new">
          <Plus aria-hidden /> Record expense
        </LinkButton>
      </PageHeader>
      <FinanceTabs active="expenses" />
      <Filters
        search="Search description or reference"
        range
        filters={[
          { name: "kind", label: "Project and general", options: [{ value: "project", label: "Project expenses" }, { value: "general", label: "General expenses" }] },
          { name: "category", label: "Category", options: options(EXPENSE_CATEGORY) },
          { name: "paid", label: "Paid from", options: [{ value: "business", label: "Business money" }, ...partners.map((item) => ({ value: item.value, label: `${item.label}'s money` }))] },
          { name: "project", label: "Project", source: "projects", current: project?.name },
        ]}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total" value={<Money value={onProjects + general} />} />
        <Stat label="On projects" value={<Money value={onProjects} />} />
        <Stat label="General" value={<Money value={general} />} />
        <Stat label="Paid personally by partners" value={<Money value={personal} />} />
      </div>
      <DataTable
        caption="Expenses"
        rows={expenses}
        rowKey={(row) => row.id}
        href={(row) => `/expenses/${row.id}`}
        muted={(row) => !!row.reversal || !!row.reversalOfId}
        empty={
          filtered ? (
            <EmptyState icon={ReceiptText} title="No expenses match these filters" />
          ) : (
            <EmptyState icon={ReceiptText} title="No expenses recorded yet" action={<LinkButton href="/expenses/new"><Plus aria-hidden /> Record expense</LinkButton>}>
              Add components, hosting, printing or travel. Choose a project, or leave it as a general cost.
            </EmptyState>
          )
        }
        columns={[
          { key: "description", header: "Expense", mobile: "title", cell: (row) => row.description },
          { key: "code", header: "Number", mobile: "hidden", cell: (row) => <span className="text-muted-foreground">{code("expense", row.number)}</span> },
          { key: "date", header: "Date", cell: (row) => formatDay(row.spentOn) },
          { key: "category", header: "Category", cell: (row) => EXPENSE_CATEGORY[row.category] },
          { key: "project", header: "Project", cell: (row) => row.project?.name ?? "General" },
          { key: "paid", header: "Paid from", cell: (row) => (row.paidByPartner ? `${row.paidByPartner.name}'s money` : "Business money") },
          { key: "receipt", header: "Receipt", mobile: "hidden", cell: (row) => (row._count.receipts ? "Attached" : <span className="text-faint">None</span>) },
          { key: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amountPaise} /> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "expense" : "expenses"} />
    </>
  );
}
