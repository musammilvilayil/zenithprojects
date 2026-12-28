import type { Metadata } from "next";
import { Pencil, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { archiveCollege, deleteCollege } from "@/actions/crm";
import { ActivityList } from "@/components/activity-list";
import { Details, EmptyState, LinkButton, LinkTabs, Money, PageHeader, Panel, Stat, Tag } from "@/components/common";
import { LeadMiniList } from "@/components/crm/lead-list";
import { DataTable } from "@/components/data-table";
import { ProjectMiniList } from "@/components/projects/list";
import { RecordMenu } from "@/components/record-menu";
import { REFERRAL_STATUS, REFERRAL_TYPE } from "@/lib/labels";
import { sum } from "@/lib/money";
import { formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "College" };

export default async function CollegePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  await requireUser("crm.manage");
  const { id } = await params;
  const { tab = "projects" } = await searchParams;
  const college = await db.college.findUnique({
    where: { id },
    include: { departments: { orderBy: { name: "asc" } }, clients: { orderBy: { name: "asc" }, take: 200 }, referrals: { orderBy: { name: "asc" } }, projects: { select: { id: true, status: true } }, _count: { select: { leads: { where: { mergedIntoId: null } }, clients: true } } },
  });
  if (!college) notFound();
  const book = await loadBook(db, college.projects.map((project) => project.id));
  const live = college.projects.filter((project) => project.status !== "CANCELLED").map((project) => projectPosition(book, project.id));
  const activity = tab === "activity" ? await db.activityLog.findMany({ where: { OR: [{ entity: "College", entityId: id }, { project: { collegeId: id } }] }, orderBy: { createdAt: "desc" }, take: 60, include: { user: { select: { name: true } } } }) : [];
  const tabs = [
    { key: "projects", label: "Projects", count: college.projects.length },
    { key: "enquiries", label: "Enquiries", count: college._count.leads },
    { key: "clients", label: "Clients", count: college._count.clients },
    { key: "referrals", label: "Referral people", count: college.referrals.length },
    { key: "activity", label: "Activity" },
  ].map((item) => ({ ...item, href: item.key === "projects" ? `/colleges/${id}` : `/colleges/${id}?tab=${item.key}` }));
  return (
    <>
      <PageHeader title={college.name} description={college.location ?? undefined} back={{ href: "/colleges", label: "Colleges" }} meta={college.archivedAt ? <Tag>Archived</Tag> : undefined}>
        <LinkButton href={`/colleges/${id}/edit`} variant="outline">
          <Pencil aria-hidden /> Edit
        </LinkButton>
        <LinkButton href={`/enquiries/new?college=${id}`}>
          <Plus aria-hidden /> New enquiry
        </LinkButton>
        <RecordMenu id={id} name={college.name} archived={!!college.archivedAt} archive={archiveCollege} remove={college.projects.length || college._count.leads || college._count.clients ? undefined : deleteCollege} backTo="/colleges" archiveNote="It leaves the college list and the pickers. Linked clients and projects are not changed." />
      </PageHeader>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Projects" value={live.length} hint="Not counting cancelled ones" />
        <Stat label="Agreed value" value={<Money value={sum(live.map((item) => item.agreed))} />} />
        <Stat label="Collected" value={<Money value={sum(live.map((item) => item.costs.collected))} />} />
        <Stat label="Enquiries" value={college._count.leads} />
      </div>
      <Panel title="Details" className="mb-5">
        <Details
          columns={3}
          items={[
            { label: "Contact", value: college.contactName },
            { label: "Phone", value: college.contactPhone && <a href={`tel:${college.contactPhone}`}>{formatPhone(college.contactPhone)}</a> },
            { label: "Email", value: college.contactEmail && <a href={`mailto:${college.contactEmail}`}>{college.contactEmail}</a> },
            { label: "Address", value: college.address },
            { label: "Departments", value: college.departments.map((item) => item.name).join(", ") },
            { label: "Notes", value: college.notes },
          ]}
        />
      </Panel>
      <LinkTabs label="College records" active={tab} items={tabs} />
      {tab === "enquiries" ? (
        <LeadMiniList where={{ collegeId: id }} empty="Enquiries from this college are listed here." />
      ) : tab === "clients" ? (
        <DataTable
          caption="Clients"
          rows={college.clients}
          rowKey={(client) => client.id}
          href={(client) => `/clients/${client.id}`}
          empty={<EmptyState title="No clients yet">Clients from this college are listed here.</EmptyState>}
          columns={[
            { key: "name", header: "Client", cell: (client) => client.name, mobile: "title" },
            { key: "course", header: "Course", cell: (client) => client.course ?? "—" },
            { key: "year", header: "Academic year", cell: (client) => client.academicYear ?? "—" },
            { key: "phone", header: "Phone", cell: (client) => formatPhone(client.phone ?? client.whatsapp) || "—" },
          ]}
        />
      ) : tab === "referrals" ? (
        <DataTable
          caption="Referral people"
          rows={college.referrals}
          rowKey={(referral) => referral.id}
          href={(referral) => `/referrals/${referral.id}`}
          empty={<EmptyState title="No referral people here">Projects from this college may still come from someone else. Each project keeps its own source.</EmptyState>}
          columns={[
            { key: "name", header: "Name", cell: (referral) => referral.name, mobile: "title" },
            { key: "type", header: "Type", cell: (referral) => REFERRAL_TYPE[referral.type] },
            { key: "status", header: "Status", cell: (referral) => REFERRAL_STATUS[referral.status] },
            { key: "phone", header: "Phone", cell: (referral) => formatPhone(referral.phone) || "—" },
          ]}
        />
      ) : tab === "activity" ? (
        <Panel>
          <ActivityList items={activity} empty="Changes to this college and its projects appear here." />
        </Panel>
      ) : (
        <ProjectMiniList where={{ collegeId: id }} empty="Projects for clients of this college are listed here." />
      )}
    </>
  );
}
