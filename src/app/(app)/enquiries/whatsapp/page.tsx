import type { Metadata } from "next";
import { ArrowLeft, Bot, Check, CheckCheck, Clock, MessageCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Details, EmptyState, LinkButton, Notice, PageHeader, Panel, Tag, TextLink } from "@/components/common";
import { EnquiryTabs } from "@/components/crm/tabs";
import { Filters } from "@/components/filters";
import { InboxRefresh } from "@/components/whatsapp/refresh";
import { ReplyBox } from "@/components/whatsapp/reply";
import { CategoryControl, ConversationNotes, ConversationReferralDialog, NewChatDialog, ReviewButtons } from "@/components/whatsapp/review";
import type { Prisma, WhatsAppMessage } from "@/generated/prisma/client";
import { cn } from "@/lib/cn";
import { formatDay, formatTime, formatTimestamp, timeAgo, today } from "@/lib/dates";
import { code, MESSAGE_CATEGORY, MESSAGE_CATEGORY_TONE, MESSAGE_ORIGIN, MESSAGE_STATUS, options, REFERRAL_SOURCE, REVIEW_STATUS, REVIEW_STATUS_TONE } from "@/lib/labels";
import { formatPhone, phoneDigits } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getIntegration, missingFields } from "@/server/integrations/store";
import { contains, oneOf, type Search } from "@/server/list";
import { suggestionSchema } from "@/server/whatsapp/classify";
import { windowEndsAt } from "@/server/whatsapp/inbox";

export const metadata: Metadata = { title: "WhatsApp inbox" };

const LIST_SIZE = 60;

export default async function WhatsAppPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("whatsapp.manage");
  const params = await searchParams;
  const review = params.review === "ALL" ? undefined : (oneOf(params.review, REVIEW_STATUS) ?? "PENDING");
  const category = oneOf(params.category, MESSAGE_CATEGORY);
  const q = params.q?.trim();
  const digits = phoneDigits(q);
  const where: Prisma.WhatsAppConversationWhereInput = {
    ...(review && !q ? { reviewStatus: review } : {}),
    ...(category ? { category } : {}),
    ...(q ? { OR: [{ contact: { name: contains(q) } }, { contact: { profileName: contains(q) } }, { messages: { some: { body: contains(q) } } }, ...(digits.length >= 4 ? [{ contact: { phoneKey: { contains: digits } } }] : [])] } : {}),
  };
  const [conversations, total, values, selected] = await Promise.all([
    db.whatsAppConversation.findMany({ where, orderBy: { lastMessageAt: { sort: "desc", nulls: "last" } }, take: LIST_SIZE, include: { contact: true, messages: { orderBy: { sentAt: "desc" }, take: 1 } } }),
    db.whatsAppConversation.count({ where }),
    getIntegration("whatsapp"),
    params.c ? db.whatsAppConversation.findUnique({ where: { id: params.c }, include: { contact: { include: { client: true, referral: true } }, referral: true, lead: true, messages: { orderBy: { sentAt: "desc" }, take: 300, include: { sentBy: { select: { name: true } } } } } }) : null,
  ]);
  const missing = missingFields("whatsapp", values);
  const link = (id: string) => `/enquiries/whatsapp?${new URLSearchParams({ ...(params.review ? { review: params.review } : {}), ...(category ? { category } : {}), ...(q ? { q } : {}), c: id })}`;
  const back = link("").replace(/[?&]c=$/, "");

  return (
    <>
      <InboxRefresh conversationId={selected?.id ?? null} unread={selected?.unread ?? 0} />
      <div className={cn(selected && "hidden lg:block")}>
        <PageHeader title="Enquiries" description="Review WhatsApp messages and decide which ones become leads.">
          <NewChatDialog />
        </PageHeader>
        <EnquiryTabs active="whatsapp" />
        {missing.length > 0 && (
          <Notice
            tone="warning"
            className="mb-4"
            title="WhatsApp is awaiting external configuration"
            action={
              <LinkButton href="/integrations#whatsapp" size="sm" variant="outline">
                Open Integrations
              </LinkButton>
            }
          >
            Messages do not arrive here automatically yet. Missing: {missing.join(", ")}. You can still add chats by hand.
          </Notice>
        )}
        <Filters
          search="Search name, number or message"
          filters={[
            { name: "review", label: "To review", options: [...options(REVIEW_STATUS).filter((item) => item.value !== "PENDING"), { value: "ALL", label: "All chats" }] },
            { name: "category", label: "Category", options: options(MESSAGE_CATEGORY) },
          ]}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)_19rem]">
        <section aria-label="Chats" className={cn("overflow-hidden rounded-xl border bg-surface", selected && "hidden lg:block")}>
          {conversations.length ? (
            <ul className="max-h-[calc(100dvh-12rem)] divide-y overflow-y-auto">
              {conversations.map((item) => {
                const last = item.messages[0];
                return (
                  <li key={item.id}>
                    <Link href={link(item.id)} aria-current={item.id === selected?.id ? "true" : undefined} className={cn("block px-4 py-3 hover:bg-elevated", item.id === selected?.id && "bg-elevated")}>
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={cn("truncate text-sm", item.unread > 0 && "font-semibold")}>{contactName(item.contact)}</span>
                        {item.lastMessageAt && <span className="shrink-0 text-xs text-faint">{timeAgo(item.lastMessageAt)}</span>}
                      </span>
                      <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {last?.direction === "OUTBOUND" && "You: "}
                        {last ? (last.body ?? `[${last.type}]`) : "No messages"}
                      </span>
                      <span className="mt-2 flex items-center gap-1.5">
                        <Tag tone={MESSAGE_CATEGORY_TONE[item.category]}>{MESSAGE_CATEGORY[item.category]}</Tag>
                        {item.reviewStatus !== "PENDING" && <Tag tone={REVIEW_STATUS_TONE[item.reviewStatus]}>{REVIEW_STATUS[item.reviewStatus]}</Tag>}
                        {item.unread > 0 && <span className="tnum ml-auto rounded-full bg-gold px-1.5 text-xs font-semibold text-primary-foreground">{item.unread}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
              {total > conversations.length && <li className="px-4 py-3 text-xs text-faint">Showing the latest {conversations.length} of {total}. Search to find older chats.</li>}
            </ul>
          ) : (
            <EmptyState icon={MessageCircle} title={q || category || params.review ? "No chats match" : "Nothing to review"}>
              {missing.length ? "Connect WhatsApp, or add a chat by hand." : "New messages appear here as they arrive."}
            </EmptyState>
          )}
        </section>

        {selected ? <Conversation item={selected} connected={!missing.length} back={back} /> : <div className="hidden rounded-xl border bg-surface lg:block xl:col-span-2"><EmptyState icon={MessageCircle} title="Choose a chat">Its messages and suggested details open here.</EmptyState></div>}
      </div>
    </>
  );
}

const contactName = (contact: { name: string | null; profileName: string | null; phone: string | null; username: string | null }) => contact.name || contact.profileName || formatPhone(contact.phone) || (contact.username && `@${contact.username}`) || "Unknown contact";

type Selected = Prisma.WhatsAppConversationGetPayload<{ include: { contact: { include: { client: true; referral: true } }; referral: true; lead: true; messages: { include: { sentBy: { select: { name: true } } } } } }>;

function Conversation({ item, connected, back }: { item: Selected; connected: boolean; back: string }) {
  const { contact } = item;
  const suggestion = suggestionSchema.safeParse(item.suggestion).data;
  const ends = windowEndsAt(item.lastInboundAt);
  const open = !!ends && ends > new Date();
  const messages = item.messages.toReversed();
  return (
    <>
      <section aria-label={`Chat with ${contactName(contact)}`} className="flex min-w-0 flex-col rounded-xl border bg-surface">
        <header className="flex items-center gap-3 border-b px-4 py-3">
          <Link href={back} className="text-muted-foreground lg:hidden" aria-label="Back to chats">
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold">{contactName(contact)}</h2>
            <p className="truncate text-xs text-muted-foreground">{formatPhone(contact.phone) || (contact.username ? `@${contact.username}` : "Number not shared")}</p>
          </div>
          <Tag tone={REVIEW_STATUS_TONE[item.reviewStatus]}>{REVIEW_STATUS[item.reviewStatus]}</Tag>
        </header>
        <ol className="flex max-h-[calc(100dvh-20rem)] min-h-64 flex-col-reverse gap-2 overflow-y-auto px-4 py-4">
          {/* Reversed so the newest message is in view when the chat opens. */}
          {messages
            .map((message, index) => {
              const own = today(message.sentAt);
              const before = messages[index - 1];
              const heading = !before || today(before.sentAt) !== own ? formatDay(own) : null;
              return <Message key={message.id} message={message} heading={heading} />;
            })
            .toReversed()}
        </ol>
        <ReplyBox conversationId={item.id} connected={connected} canMessage={!!(contact.waId || contact.userId)} windowOpen={open} windowText={open ? `Free replies until ${formatTimestamp(ends)}` : "Templates only"} />
      </section>

      <aside aria-label="Review" className="flex min-w-0 flex-col gap-4 lg:col-start-2 xl:col-start-auto">
        <Panel title="Your decision">
          <ReviewButtons conversationId={item.id} status={item.reviewStatus} client={contact.client} />
          {item.lead && (
            <p className="mt-3 text-sm">
              Linked to <TextLink href={`/enquiries/${item.lead.id}`}>{item.lead.clientName}</TextLink> ({code("lead", item.lead.number)})
            </p>
          )}
        </Panel>
        <Panel title="Suggested details" description={item.classifiedBy ? `Read by ${item.classifiedBy === "Rules" ? "keyword rules" : item.classifiedBy}. Check before using.` : "Not read yet."}>
          <CategoryControl conversationId={item.id} category={item.category} />
          {suggestion && (
            <>
              <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
                <Bot className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {suggestion.reason} Confidence: {suggestion.confidence}.
              </p>
              <div className="mt-4">
                <Details
                  columns={1}
                  items={[
                    { label: "Name", value: suggestion.clientName },
                    { label: "College", value: suggestion.college },
                    { label: "Course", value: suggestion.course },
                    { label: "Project type", value: suggestion.projectType },
                    { label: "Requirements", value: suggestion.requirements },
                    { label: "Budget", value: suggestion.budget },
                    { label: "Says they were referred by", value: suggestion.referral },
                  ].filter((row) => row.value)}
                />
              </div>
            </>
          )}
        </Panel>
        <Panel title="Referral source" action={<ConversationReferralDialog conversationId={item.id} source={item.referralSource} referral={item.referral} />}>
          <p className="text-sm">{item.referral ? <TextLink href={`/referrals/${item.referral.id}`}>{item.referral.name}</TextLink> : REFERRAL_SOURCE[item.referralSource]}</p>
          <p className="mt-1 text-xs text-muted-foreground">{item.referralEvidence ?? "Nothing in the chat or your records shows who referred them."}</p>
        </Panel>
        <Panel title="Contact">
          <Details
            columns={1}
            items={[
              { label: "WhatsApp profile name", value: contact.profileName },
              { label: "Client record", value: contact.client && <TextLink href={`/clients/${contact.client.id}`}>{contact.client.name}</TextLink> },
              { label: "Known referral person", value: contact.referral && <TextLink href={`/referrals/${contact.referral.id}`}>{contact.referral.name}</TextLink> },
              { label: "First seen", value: formatTimestamp(contact.createdAt) },
            ]}
          />
        </Panel>
        <Panel>
          <ConversationNotes conversationId={item.id} notes={item.notes ?? ""} />
        </Panel>
      </aside>
    </>
  );
}

function Message({ message, heading }: { message: WhatsAppMessage & { sentBy: { name: string } | null }; heading: string | null }) {
  const mine = message.direction === "OUTBOUND";
  const Icon = message.status === "FAILED" ? TriangleAlert : message.status === "PENDING" ? Clock : message.status === "SENT" ? Check : CheckCheck;
  return (
    <li className="flex flex-col">
      {heading && <p className="my-2 self-center text-xs text-faint">{heading}</p>}
      <div className={cn("max-w-[85%] rounded-xl px-3 py-2 text-sm", mine ? "self-end bg-gold-soft" : "self-start bg-elevated")}>
        {message.mediaId && (
          <a href={`/api/whatsapp/media/${message.id}`} target="_blank" rel="noreferrer" className="mb-1 block underline underline-offset-4">
            {message.mediaFilename ?? `Open ${message.type}`}
          </a>
        )}
        {message.body ? <p className="break-words whitespace-pre-line">{message.body}</p> : !message.mediaId && <p className="text-muted-foreground italic">This type of message ({message.type}) cannot be shown here.</p>}
        <p className={cn("mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground", mine && "justify-end")}>
          {(mine || message.origin === "MANUAL") && <span>{MESSAGE_ORIGIN[message.origin]}{message.sentBy && message.origin === "API" ? ` by ${message.sentBy.name}` : ""},</span>}
          <time>{formatTime(message.sentAt)}</time>
          {mine && message.origin !== "MANUAL" && (
            <span title={MESSAGE_STATUS[message.status]} className={cn(message.status === "READ" && "text-info", message.status === "FAILED" && "text-danger")}>
              <Icon className="size-3.5" aria-hidden />
              <span className="sr-only">{MESSAGE_STATUS[message.status]}</span>
            </span>
          )}
        </p>
        {message.error && <p className="mt-1 text-xs text-danger">{message.error}</p>}
      </div>
    </li>
  );
}
