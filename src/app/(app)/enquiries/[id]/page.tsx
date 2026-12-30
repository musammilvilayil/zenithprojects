import type { Metadata } from "next";
import { ArrowRight, MessageCircle, Pencil } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { archiveLead, deleteLead } from "@/actions/crm";
import { Details, EmptyState, LinkButton, Money, Notice, PageHeader, Panel, Tag, TextLink } from "@/components/common";
import { FollowUpDialog, FollowUpDoneDialog, LeadNoteForm, LeadStatusControl, MergeButton } from "@/components/crm/lead-actions";
import { DocumentsPanel } from "@/components/documents/panel";
import { RecordMenu } from "@/components/record-menu";
import { formatDay, formatTimestamp, relativeDay, toDay, today } from "@/lib/dates";
import { code, DELETE_LEAD_NOTE, IDEA_STAGE, LEAD_ACTIVITY, LEAD_STATUS, LEAD_STATUS_TONE, PROJECT_CATEGORY, PROJECT_TYPE, REFERRAL_SOURCE } from "@/lib/labels";
import { formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { findDuplicateLeads } from "@/server/crm/service";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Enquiry" };

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("crm.manage");
  const { id } = await params;
  const lead = await db.lead.findUnique({
    where: { id },
    include: {
      college: true,
      department: true,
      referral: true,
      client: true,
      assignedPartner: true,
      project: { select: { id: true, number: true, name: true } },
      activities: { orderBy: { occurredAt: "desc" }, include: { user: { select: { name: true } } }, take: 200 },
      followUps: { orderBy: [{ doneAt: { sort: "desc", nulls: "first" } }, { dueOn: "asc" }], include: { partner: { select: { name: true } } } },
      conversations: { select: { id: true, lastMessageAt: true } },
    },
  });
  if (!lead) notFound();
  if (lead.mergedIntoId) redirect(`/enquiries/${lead.mergedIntoId}`);
  const [duplicates, partners] = await Promise.all([findDuplicateLeads(db, lead, id), partnerOptions()]);
  const now = today();
  const phone = lead.phone ?? lead.whatsapp;

  return (
    <>
      <PageHeader
        title={lead.clientName}
        back={{ href: "/enquiries", label: "Enquiries" }}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{code("lead", lead.number)}</span>
            <Tag tone={LEAD_STATUS_TONE[lead.status]}>{LEAD_STATUS[lead.status]}</Tag>
            {lead.ideaStage === "NEEDS_IDEA" && <Tag tone="warning">{IDEA_STAGE.NEEDS_IDEA}</Tag>}
            {lead.archivedAt && <Tag>Archived</Tag>}
          </>
        }
      >
        {!lead.project && <LeadStatusControl id={id} status={lead.status} />}
        <LinkButton href={`/enquiries/${id}/edit`} variant="outline">
          <Pencil aria-hidden /> Edit
        </LinkButton>
        {lead.project ? (
          <LinkButton href={`/projects/${lead.project.id}`}>
            Open project <ArrowRight aria-hidden />
          </LinkButton>
        ) : (
          <LinkButton href={`/projects/new?lead=${id}`}>
            Convert to project <ArrowRight aria-hidden />
          </LinkButton>
        )}
        <RecordMenu
          id={id}
          name={lead.clientName}
          archived={!!lead.archivedAt}
          archive={archiveLead}
          remove={lead.project ? undefined : deleteLead}
          backTo="/enquiries"
          archiveNote="It leaves the main list and stops sending follow-up reminders. You can restore it at any time."
          removeNote={DELETE_LEAD_NOTE}
        />
      </PageHeader>

      {duplicates.length > 0 && !lead.project && (
        <Notice tone="warning" className="mb-5" title="This may be a duplicate">
          <ul className="mt-1 space-y-2">
            {duplicates.map((match) => (
              <li key={match.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  <TextLink href={`/enquiries/${match.id}`} className="text-foreground">
                    {match.clientName}
                  </TextLink>{" "}
                  ({code("lead", match.number)}, {LEAD_STATUS[match.status].toLowerCase()}). {match.reason}.
                </span>
                <MergeButton keepId={match.id} keepName={code("lead", match.number)} mergeId={id} mergeName={code("lead", lead.number)} redirectTo={`/enquiries/${match.id}`} />
              </li>
            ))}
          </ul>
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="What they need">
            <Details
              items={[
                { label: "Project title", value: lead.projectTitle, full: true },
                { label: "Requirements", value: lead.requirements, full: true },
                { label: "Category", value: lead.category && PROJECT_CATEGORY[lead.category] },
                { label: "Project type", value: lead.projectType && PROJECT_TYPE[lead.projectType] },
                { label: "Project idea", value: lead.ideaStage && IDEA_STAGE[lead.ideaStage] },
                { label: "Needed by", value: lead.neededBy && formatDay(toDay(lead.neededBy)) },
                { label: "Their budget", value: lead.budgetPaise === null ? null : <Money value={lead.budgetPaise} /> },
                { label: "Amount quoted", value: lead.quotedPaise === null ? null : <Money value={lead.quotedPaise} /> },
                { label: "Notes", value: lead.notes, full: true },
                ...(lead.statusReason ? [{ label: "Reason closed", value: lead.statusReason, full: true }] : []),
              ]}
            />
          </Panel>
          <Panel title="History" description="Calls, chats, meetings and changes">
            <LeadNoteForm leadId={id} />
            <ol className="mt-6 space-y-4 border-t pt-5">
              {lead.activities.map((item) => (
                <li key={item.id} className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
                  <div className="text-xs text-faint">
                    <time>{formatTimestamp(item.occurredAt)}</time>
                    <span className="block">{item.user?.name ?? "System"}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{LEAD_ACTIVITY[item.type]}</p>
                    <p className="text-sm break-words whitespace-pre-line">{item.body}</p>
                  </div>
                </li>
              ))}
              {!lead.activities.length && <li className="text-sm text-muted-foreground">Nothing recorded yet.</li>}
            </ol>
          </Panel>
          <Panel title="Files">
            <DocumentsPanel where={{ leadId: id }} links={{ leadId: id }} emptyText="Keep their requirement sheet, sample abstract or quotation here." />
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Follow-ups" action={<FollowUpDialog leadId={id} partners={partners} partnerId={lead.assignedPartnerId ?? user.partnerId} />}>
            {lead.followUps.length ? (
              <ul className="divide-y">
                {lead.followUps.map((item) => {
                  const due = toDay(item.dueOn);
                  return (
                    <li key={item.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="text-sm">
                          {formatDay(due)}{" "}
                          {item.doneAt ? <span className="text-faint">done</span> : <span className={due < now ? "text-danger" : due === now ? "text-warning" : "text-faint"}>{relativeDay(due, now)}</span>}
                        </p>
                        {(item.note || item.outcome) && <p className="text-xs break-words text-muted-foreground">{item.outcome ?? item.note}</p>}
                        {item.partner && <p className="text-xs text-faint">{item.partner.name}</p>}
                      </div>
                      {!item.doneAt && <FollowUpDoneDialog id={item.id} />}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="No follow-up planned">Set a date and the app will remind you.</EmptyState>
            )}
          </Panel>
          <Panel title="Contact">
            <Details
              columns={1}
              items={[
                { label: "Phone", value: lead.phone && <a href={`tel:${lead.phone}`}>{formatPhone(lead.phone)}</a> },
                { label: "WhatsApp", value: (lead.whatsapp ?? phone) && formatPhone(lead.whatsapp ?? phone) },
                { label: "Email", value: lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a> },
                { label: "Client record", value: lead.client && <TextLink href={`/clients/${lead.client.id}`}>{lead.client.name}</TextLink> },
                { label: "College", value: lead.college && <TextLink href={`/colleges/${lead.college.id}`}>{lead.college.name}</TextLink> },
                { label: "Department and course", value: [lead.department?.name, lead.course, lead.academicYear].filter(Boolean).join(", ") },
              ]}
            />
            {lead.conversations[0] && (
              <LinkButton href={`/enquiries/whatsapp?c=${lead.conversations[0].id}`} variant="outline" size="sm" className="mt-4">
                <MessageCircle aria-hidden /> Open WhatsApp chat
              </LinkButton>
            )}
          </Panel>
          <Panel title="Source">
            <Details
              columns={1}
              items={[
                { label: "Came through", value: REFERRAL_SOURCE[lead.referralSource] },
                { label: "Referral person", value: lead.referral && <TextLink href={`/referrals/${lead.referral.id}`}>{lead.referral.name}</TextLink> },
                { label: "Enquiry date", value: formatDay(lead.enquiryDate) },
                { label: "Handled by", value: lead.assignedPartner?.name },
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
