import type { Metadata } from "next";
import { Pencil, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { archiveClient, deleteClient } from "@/actions/crm";
import { Details, LinkButton, Money, PageHeader, Panel, Stat, Tag, TextLink } from "@/components/common";
import { LeadMiniList } from "@/components/crm/lead-list";
import { DocumentsPanel } from "@/components/documents/panel";
import { ProjectMiniList } from "@/components/projects/list";
import { RecordMenu } from "@/components/record-menu";
import { formatDay, today } from "@/lib/dates";
import { code } from "@/lib/labels";
import { sum } from "@/lib/money";
import { formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadBook } from "@/server/finance/book";
import { projectPosition } from "@/server/finance/engine";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("crm.manage");
  const { id } = await params;
  const client = await db.client.findUnique({ where: { id }, include: { college: true, department: true, projects: { select: { id: true } }, whatsappContacts: { select: { conversation: { select: { id: true } } } } } });
  if (!client) notFound();
  const book = await loadBook(db, client.projects.map((project) => project.id));
  const positions = client.projects.map((project) => projectPosition(book, project.id));
  const chat = client.whatsappContacts.find((contact) => contact.conversation)?.conversation;
  return (
    <>
      <PageHeader
        title={client.name}
        back={{ href: "/clients", label: "Clients" }}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{code("client", client.number)}</span>
            {client.archivedAt && <Tag>Archived</Tag>}
          </>
        }
      >
        <LinkButton href={`/clients/${id}/edit`} variant="outline">
          <Pencil aria-hidden /> Edit
        </LinkButton>
        <LinkButton href={`/projects/new?client=${id}`}>
          <Plus aria-hidden /> New project
        </LinkButton>
        <RecordMenu id={id} name={client.name} archived={!!client.archivedAt} archive={archiveClient} remove={client.projects.length ? undefined : deleteClient} backTo="/clients" archiveNote="Their projects and payments stay exactly as they are. They only leave the client list." />
      </PageHeader>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Projects" value={client.projects.length} />
        <Stat label="Agreed in total" value={<Money value={sum(positions.map((item) => item.agreed))} />} />
        <Stat label="Paid so far" value={<Money value={sum(positions.map((item) => item.costs.collected))} />} />
        <Stat label="Still to pay" value={<Money value={sum(positions.map((item) => item.outstanding))} />} />
      </div>
      <div className="flex flex-col gap-5">
        <Panel title="Details">
          <Details
            columns={3}
            items={[
              { label: "Phone", value: client.phone && <a href={`tel:${client.phone}`}>{formatPhone(client.phone)}</a> },
              { label: "WhatsApp", value: chat ? <TextLink href={`/enquiries/whatsapp?c=${chat.id}`}>{formatPhone(client.whatsapp ?? client.phone) || "Open chat"}</TextLink> : formatPhone(client.whatsapp ?? client.phone) },
              { label: "Email", value: client.email && <a href={`mailto:${client.email}`}>{client.email}</a> },
              { label: "College", value: client.college && <TextLink href={`/colleges/${client.college.id}`}>{client.college.name}</TextLink> },
              { label: "Department", value: client.department?.name },
              { label: "Course and year", value: [client.course, client.academicYear].filter(Boolean).join(", ") },
              { label: "Address", value: client.address },
              { label: "Client since", value: formatDay(today(client.createdAt)) },
              { label: "Notes", value: client.notes, full: true },
            ]}
          />
        </Panel>
        <div>
          <h2 className="mb-3 text-sm font-semibold">Projects</h2>
          <ProjectMiniList where={{ clientId: id }} empty="Start one from here, or convert an enquiry." />
        </div>
        <div>
          <h2 className="mb-3 text-sm font-semibold">Enquiries</h2>
          <LeadMiniList where={{ clientId: id }} empty="Enquiries linked to this client are listed here." />
        </div>
        <Panel title="Files">
          <DocumentsPanel where={{ clientId: id }} links={{ clientId: id }} emptyText="Quotations, ID cards and other client files." />
        </Panel>
      </div>
    </>
  );
}
