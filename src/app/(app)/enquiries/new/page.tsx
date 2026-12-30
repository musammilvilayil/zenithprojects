import type { Metadata } from "next";
import { LeadForm } from "@/components/crm/lead-form";
import { Notice, PageHeader } from "@/components/common";
import { suggestionSchema } from "@/server/whatsapp/classify";
import { PROJECT_TYPE } from "@/lib/labels";
import { parseRupees, toRupeeInput } from "@/lib/money";
import { requireUser } from "@/server/auth/session";
import { leadDefaults, partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import { env } from "@/server/env";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "New enquiry" };

/** "BTech mini project" matches the BTech type. Anything unclear is left for the person to choose. */
function matchType(value: string | null | undefined): string {
  const words = (value ?? "").toLowerCase().replace(/[^a-z ]/g, "");
  return Object.keys(PROJECT_TYPE).find((key) => key !== "OTHER" && words.includes(key.split("_")[0]!.toLowerCase())) ?? "";
}

export default async function NewEnquiryPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser("crm.manage");
  const params = await searchParams;
  const partners = await partnerOptions();
  const defaults = { ...leadDefaults(), assignedPartnerId: user.partnerId ?? "" };
  const labels: Record<string, string> = {};
  const conversation = params.conversation
    ? await db.whatsAppConversation.findUnique({ where: { id: params.conversation }, include: { contact: { include: { client: true } }, referral: true, messages: { where: { direction: "INBOUND", body: { not: null } }, orderBy: { sentAt: "desc" }, take: 12 } } })
    : null;

  if (conversation) {
    const suggestion = suggestionSchema.safeParse(conversation.suggestion).data;
    const { contact } = conversation;
    const collegeName = suggestion?.college?.trim();
    const college = collegeName ? await db.college.findFirst({ where: { name: { equals: collegeName, mode: "insensitive" } } }) : null;
    const typed = conversation.messages.toReversed().map((message) => message.body).join("\n");
    Object.assign(defaults, {
      clientName: suggestion?.clientName || contact.client?.name || contact.name || contact.profileName || "",
      whatsapp: contact.phone ?? "",
      phone: suggestion?.phone ?? "",
      college: college?.id ?? (collegeName ? `new:${collegeName}` : ""),
      course: suggestion?.course ?? "",
      requirements: suggestion?.requirements || typed,
      budget: toRupeeInput(parseRupees(suggestion?.budget ?? "")),
            projectType: matchType(suggestion?.projectType),
      referralSource: conversation.referralSource === "UNKNOWN" ? "WHATSAPP" : conversation.referralSource,
      referralId: conversation.referralId ?? "",
      clientId: contact.clientId ?? "",
    });
    if (college) labels[college.id] = college.name;
    if (conversation.referral) labels[conversation.referral.id] = conversation.referral.name;
    if (contact.client) labels[contact.client.id] = contact.client.name;
  } else if (params.college) {
    const college = await db.college.findUnique({ where: { id: params.college }, select: { id: true, name: true } });
    if (college) {
      defaults.college = college.id;
      labels[college.id] = college.name;
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New enquiry" back={conversation ? { href: `/enquiries/whatsapp?c=${conversation.id}`, label: "WhatsApp inbox" } : { href: "/enquiries", label: "Enquiries" }} />
      {conversation && (
        <Notice className="mb-5" title="Filled in from the WhatsApp chat">
          These details are suggestions read from the messages. Check each one before saving.
        </Notice>
      )}
      <LeadForm defaults={defaults} labels={labels} partners={partners} conversationId={conversation?.id} limitMb={env.uploadMaxBytes / 1024 / 1024} />
    </div>
  );
}
