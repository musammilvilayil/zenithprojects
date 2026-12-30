import type { Metadata } from "next";
import { Building2, Pencil, Plus } from "lucide-react";
import { EmptyState, LinkButton, Money, PageHeader } from "@/components/common";
import { PeopleTabs } from "@/components/crm/tabs";
import { DataTable, RowActions } from "@/components/data-table";
import { Filters, Pagination } from "@/components/filters";
import type { Prisma } from "@/generated/prisma/client";
import { sum } from "@/lib/money";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { contains, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Colleges" };

export default async function CollegesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("crm.manage");
  const params = await searchParams;
  const q = params.q?.trim();
  const where: Prisma.CollegeWhereInput = {
    archivedAt: params.archived === "yes" ? { not: null } : null,
    ...(params.projects === "yes" ? { projects: { some: {} } } : params.projects === "no" ? { projects: { none: {} } } : {}),
    ...(q ? { OR: [{ name: contains(q) }, { location: contains(q) }, { contactName: contains(q) }] } : {}),
  };
  const total = await db.college.count({ where });
  const { page, pages, skip, take } = readPage(params, total);
  const colleges = await db.college.findMany({
    where,
    orderBy: { name: "asc" },
    skip,
    take,
    include: { _count: { select: { clients: true, leads: { where: { mergedIntoId: null } }, referrals: true } }, projects: { where: { status: { not: "CANCELLED" } }, select: { agreedPaise: true } } },
  });
  return (
    <>
      <PageHeader title="People" description="Where clients study, and the work each college brings.">
        <LinkButton href="/colleges/new">
          <Plus aria-hidden /> New college
        </LinkButton>
      </PageHeader>
      <PeopleTabs active="colleges" />
      <Filters
        search="Search name, place or contact"
        filters={[
          { name: "projects", label: "Projects", options: [{ value: "yes", label: "With projects" }, { value: "no", label: "No projects yet" }] },
          { name: "archived", label: "Active", options: [{ value: "yes", label: "Archived" }] },
        ]}
      />
      <DataTable
        caption="Colleges"
        rows={colleges}
        rowKey={(college) => college.id}
        href={(college) => `/colleges/${college.id}`}
        empty={
          q || params.projects || params.archived ? (
            <EmptyState icon={Building2} title="No colleges match these filters" />
          ) : (
            <EmptyState icon={Building2} title="No colleges yet" action={<LinkButton href="/colleges/new"><Plus aria-hidden /> New college</LinkButton>}>
              You can also type a new college name while saving an enquiry.
            </EmptyState>
          )
        }
        columns={[
          { key: "name", header: "College", cell: (college) => college.name, mobile: "title" },
          { key: "location", header: "Location", cell: (college) => college.location ?? <span className="text-faint">—</span> },
          { key: "leads", header: "Enquiries", align: "right", cell: (college) => college._count.leads },
          { key: "clients", header: "Clients", align: "right", cell: (college) => college._count.clients },
          { key: "referrals", header: "Referral people", align: "right", cell: (college) => college._count.referrals, mobile: "hidden" },
          { key: "projects", header: "Projects", align: "right", cell: (college) => college.projects.length },
          { key: "value", header: "Agreed value", align: "right", cell: (college) => <Money value={sum(college.projects.map((project) => project.agreedPaise))} /> },
          {
            key: "actions",
            header: "Actions",
            align: "right",
            cell: (college) => (
              <RowActions>
                <LinkButton href={`/colleges/${college.id}/edit`} size="sm" variant="ghost" aria-label={`Edit ${college.name}`}>
                  <Pencil aria-hidden /> Edit
                </LinkButton>
              </RowActions>
            ),
          },
        ]}
      />
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "college" : "colleges"} />
    </>
  );
}
