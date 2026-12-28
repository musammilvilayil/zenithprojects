import type { Metadata } from "next";
import { Plus, Users } from "lucide-react";
import { EmptyState, LinkButton, Money, PageHeader } from "@/components/common";
import { PeopleTabs } from "@/components/crm/tabs";
import { DataTable } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import type { Prisma } from "@/generated/prisma/client";
import { code, parseCode } from "@/lib/labels";
import { sum } from "@/lib/money";
import { formatPhone, phoneDigits } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";
import { contains, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("crm.manage");
  const params = await searchParams;
  const q = params.q?.trim();
  const digits = phoneDigits(q);
  const number = q ? parseCode("client", q) : null;
  const where: Prisma.ClientWhereInput = {
    archivedAt: params.archived === "yes" ? { not: null } : null,
    ...(params.college ? { collegeId: params.college } : {}),
    ...(params.projects === "yes" ? { projects: { some: {} } } : params.projects === "no" ? { projects: { none: {} } } : {}),
    ...(q ? { OR: [{ name: contains(q) }, { email: contains(q) }, { college: { name: contains(q) } }, ...(digits.length >= 4 ? [{ phoneKey: { contains: digits } }, { whatsappKey: { contains: digits } }] : []), ...(number ? [{ number }] : [])] } : {}),
  };
  const [total, college] = await Promise.all([db.client.count({ where }), params.college ? db.college.findUnique({ where: { id: params.college }, select: { name: true } }) : null]);
  const { page, pages, skip, take } = readPage(params, total);
  const clients = await db.client.findMany({ where, orderBy: { number: "desc" }, skip, take, include: { college: { select: { name: true } }, projects: { select: { id: true } } } });
  const book = await loadBook(db, clients.flatMap((client) => client.projects.map((project) => project.id)));
  const due = (client: (typeof clients)[number]) => sum(client.projects.map((project) => projectPosition(book, project.id).outstanding));
  const filtered = Object.keys(params).some((key) => key !== "page");
  return (
    <>
      <PageHeader title="People" description="People and businesses with projects, or who may come back.">
        <LinkButton href="/clients/new">
          <Plus aria-hidden /> New client
        </LinkButton>
      </PageHeader>
      <PeopleTabs active="clients" />
      <Filters
        search="Search name, phone, email or college"
        filters={[
          { name: "college", label: "College", source: "colleges", current: college?.name },
          { name: "projects", label: "Projects", options: [{ value: "yes", label: "With projects" }, { value: "no", label: "No projects yet" }] },
          { name: "archived", label: "Active", options: [{ value: "yes", label: "Archived" }] },
        ]}
      />
      <DataTable
        caption="Clients"
        rows={clients}
        rowKey={(client) => client.id}
        href={(client) => `/clients/${client.id}`}
        empty={
          filtered ? (
            <EmptyState icon={Users} title="No clients match these filters" />
          ) : (
            <EmptyState icon={Users} title="No clients yet" action={<LinkButton href="/clients/new"><Plus aria-hidden /> New client</LinkButton>}>
              A client record is also created when you turn an enquiry into a project.
            </EmptyState>
          )
        }
        columns={[
          { key: "name", header: "Client", cell: (client) => client.name, mobile: "title" },
          { key: "code", header: "Code", cell: (client) => <span className="text-muted-foreground">{code("client", client.number)}</span>, mobile: "hidden" },
          { key: "phone", header: "Phone", cell: (client) => formatPhone(client.phone ?? client.whatsapp) || <span className="text-faint">—</span> },
          { key: "college", header: "College", cell: (client) => client.college?.name ?? <span className="text-faint">—</span> },
          { key: "course", header: "Course", cell: (client) => client.course ?? <span className="text-faint">—</span>, mobile: "hidden" },
          { key: "projects", header: "Projects", align: "right", cell: (client) => client.projects.length },
          { key: "due", header: "Still to pay", align: "right", cell: (client) => <Money value={due(client)} /> },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "client" : "clients"} />
    </>
  );
}
