import type { Metadata } from "next";
import { Inbox, MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { setLeadStatus } from "@/actions/crm";
import { Board } from "@/components/board";
import { EmptyState, LinkButton, Money, PageHeader, Tag } from "@/components/common";
import { DeleteLeadButton } from "@/components/crm/lead-actions";
import { ConvertButton } from "@/components/projects/convert-dialog";
import { DataTable, RowActions } from "@/components/data-table";
import { Filters, Pagination, ViewSwitch } from "@/components/filters";
import { ShareForm } from "@/components/crm/share-form";
import { EnquiryTabs } from "@/components/crm/tabs";
import { formatDay, relativeDay, toDay, today } from "@/lib/dates";
import { code, LEAD_STATUS, LEAD_STATUS_TONE, options, PROJECT_CATEGORY, REFERRAL_SOURCE } from "@/lib/labels";
import { formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { leadWhere, partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { convertDefaults } from "@/server/projects/view";
import { readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Enquiries" };

const include = {
  college: { select: { name: true } },
  referral: { select: { name: true } },
  assignedPartner: { select: { name: true } },
  client: { select: { name: true } },
  project: { select: { id: true } },
  followUps: { where: { doneAt: null }, orderBy: { dueOn: "asc" as const }, take: 1, select: { dueOn: true } },
};
const PER_COLUMN = 50;
const CLOSED = ["LOST", "REJECTED"];

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("crm.manage");
  const params = await searchParams;
  const board = params.view === "board";
  const where = leadWhere(board ? { ...params, status: undefined } : params);
  const [total, partners, college, referral] = await Promise.all([
    db.lead.count({ where }),
    partnerOptions(),
    params.college ? db.college.findUnique({ where: { id: params.college }, select: { name: true } }) : null,
    params.referral ? db.referral.findUnique({ where: { id: params.referral }, select: { name: true } }) : null,
  ]);
  const { page, pages, skip, take } = readPage(params, total);
  const now = today();
  const statuses = Object.keys(LEAD_STATUS) as (keyof typeof LEAD_STATUS)[];
  const groups = board ? await Promise.all(statuses.map((status) => db.lead.findMany({ where: { AND: [where, { status }] }, include, orderBy: { updatedAt: "desc" }, take: PER_COLUMN }))) : [];
  const counts = board ? await db.lead.groupBy({ by: ["status"], where, _count: true }) : [];
  const leads = board ? [] : await db.lead.findMany({ where, include, orderBy: { number: "desc" }, skip, take });

  const followUp = (lead: { followUps: { dueOn: Date }[] }) => {
    const due = lead.followUps[0] ? toDay(lead.followUps[0].dueOn) : null;
    return due ? <span className={due < now ? "text-danger" : due === now ? "text-warning" : undefined}>{relativeDay(due, now)}</span> : <span className="text-faint">—</span>;
  };
  const filtered = Object.keys(params).some((key) => !["view", "page"].includes(key));

  return (
    <>
      <PageHeader title="Enquiries" description="Everyone who has asked about a project, from first message to confirmed work.">
        <ViewSwitch views={[{ value: "table", label: "Table" }, { value: "board", label: "Board" }]} />
        <ShareForm url={`${env.appUrl}/start`} />
        <LinkButton href="/enquiries/new">
          <Plus aria-hidden /> New enquiry
        </LinkButton>
      </PageHeader>
      <EnquiryTabs active="all" />
      <Filters
        search="Search name, phone, college or need"
        range
        keep={["view"]}
        filters={[
          ...(board ? [] : [{ name: "status", label: "Status", options: [{ value: "OPEN", label: "All open" }, ...options(LEAD_STATUS)] }]),
          { name: "category", label: "Category", options: options(PROJECT_CATEGORY) },
          { name: "source", label: "Source", options: options(REFERRAL_SOURCE) },
          { name: "college", label: "College", source: "colleges", current: college?.name },
          { name: "referral", label: "Referral person", source: "referrals", current: referral?.name },
          { name: "partner", label: "Handled by", options: partners },
          { name: "due", label: "Follow-up", options: [{ value: "yes", label: "Due now" }] },
          { name: "archived", label: "Active", options: [{ value: "yes", label: "Archived" }] },
        ]}
      />
      {board && total > 0 ? (
        <Board
          move={setLeadStatus}
          columns={statuses.map((key) => ({ key, label: LEAD_STATUS[key] }))}
          more={Object.fromEntries(statuses.map((status, index) => [status, { count: (counts.find((item) => item.status === status)?._count ?? 0) - groups[index]!.length, href: `/enquiries?status=${status}` }]))}
          cards={groups.flat().map((lead) => ({
            id: lead.id,
            column: lead.status,
            name: lead.clientName,
            body: (
              <div className="pr-6">
                <Link href={`/enquiries/${lead.id}`} className="block text-sm font-medium break-words hover:underline">
                  {lead.clientName}
                </Link>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{lead.projectTitle || lead.requirements || lead.college?.name || "No requirements yet"}</p>
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-faint">
                  <span>{lead.category ? PROJECT_CATEGORY[lead.category] : code("lead", lead.number)}</span>
                  {lead.quotedPaise !== null ? <Money value={lead.quotedPaise} /> : followUp(lead)}
                </div>
              </div>
            ),
          }))}
        />
      ) : (
        <>
          <DataTable
            caption="Enquiries"
            rows={leads}
            rowKey={(lead) => lead.id}
            href={(lead) => `/enquiries/${lead.id}`}
            empty={
              filtered ? (
                <EmptyState icon={Inbox} title="No enquiries match these filters">
                  Clear a filter, or search for part of a name or number.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={Inbox}
                  title="No enquiries yet"
                  action={
                    <>
                      <LinkButton href="/enquiries/new">
                        <Plus aria-hidden /> New enquiry
                      </LinkButton>
                      <LinkButton href="/enquiries/whatsapp" variant="outline">
                        <MessageCircle aria-hidden /> Open WhatsApp inbox
                      </LinkButton>
                    </>
                  }
                >
                  Send a client the form link, add an enquiry by hand, or review WhatsApp messages and turn them into leads.
                </EmptyState>
              )
            }
            columns={[
              {
                key: "name",
                header: "Client",
                mobile: "title",
                cell: (lead) => lead.clientName,
              },
              { key: "code", header: "Lead", cell: (lead) => <span className="text-muted-foreground">{code("lead", lead.number)}</span>, mobile: "hidden" },
              { key: "status", header: "Status", cell: (lead) => <Tag tone={LEAD_STATUS_TONE[lead.status]}>{LEAD_STATUS[lead.status]}</Tag> },
              { key: "phone", header: "Phone", cell: (lead) => formatPhone(lead.phone ?? lead.whatsapp) || <span className="text-faint">—</span> },
              { key: "college", header: "College", cell: (lead) => lead.college?.name ?? <span className="text-faint">—</span>, className: "max-w-52 truncate" },
              { key: "category", header: "Category", cell: (lead) => (lead.category ? PROJECT_CATEGORY[lead.category] : <span className="text-faint">—</span>), mobile: "hidden" },
              { key: "source", header: "Source", cell: (lead) => lead.referral?.name ?? REFERRAL_SOURCE[lead.referralSource] },
              { key: "quoted", header: "Quoted", align: "right", cell: (lead) => <Money value={lead.quotedPaise} /> },
              { key: "follow", header: "Follow-up", cell: followUp },
              { key: "date", header: "Enquired", cell: (lead) => formatDay(lead.enquiryDate), mobile: "hidden" },
              { key: "actions", header: "Actions", align: "right", cell: (lead) => (lead.project ? <span className="text-faint">In projects</span> : <RowActions>{!CLOSED.includes(lead.status) && <ConvertButton lead={convertDefaults(lead)} />}<DeleteLeadButton id={lead.id} name={lead.clientName} /></RowActions>) },
            ]}
          />
          <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "enquiry" : "enquiries"} />
        </>
      )}
    </>
  );
}
