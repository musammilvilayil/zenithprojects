"use client";

import { Link2, RefreshCw, UserCheck, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { classifyAgain, linkLead, saveConversationNotes, setCategory, setConversationReferral, setReview, startManualConversation } from "@/actions/whatsapp";
import { AutoForm } from "@/components/form/auto-form";
import { ActionButton, FormDialog } from "@/components/form/dialogs";
import { StatusSelect } from "@/components/status-select";
import { Button } from "@/components/ui/button";
import { MESSAGE_CATEGORY, options, REFERRAL_SOURCE } from "@/lib/labels";
import { conversationNotesSchema, conversationReferralSchema, linkLeadSchema, manualConversationSchema, reviewSchema } from "@/lib/schemas/whatsapp";
import { useRouter } from "next/navigation";

/** The human decision. Nothing becomes a lead until one of these buttons is pressed. */
export function ReviewButtons({ conversationId, status, client }: { conversationId: string; status: string; client: { id: string; name: string } | null }) {
  if (status !== "PENDING") {
    return (
      <ActionButton variant="ghost" size="sm" action={setReview} input={{ conversationId, status: "PENDING", clientId: null }} successMessage="Back in the review list">
        Review again
      </ActionButton>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button asChild className="col-span-2">
        <Link href={`/enquiries/new?conversation=${conversationId}`}>
          <UserPlus aria-hidden /> Create lead
        </Link>
      </Button>
      <FormDialog
        title="Link to an existing lead"
        trigger={
          <Button variant="outline" size="sm">
            <Link2 aria-hidden /> Link to lead
          </Button>
        }
        schema={linkLeadSchema}
        action={linkLead}
        defaults={{ conversationId, leadId: "" }}
        submitLabel="Link chat"
        successMessage="Chat linked"
        groups={[{ fields: [{ name: "leadId", label: "Lead", type: "combo", source: "leads", full: true, required: true }] }]}
      />
      <FormDialog
        title="Mark as an existing client"
        trigger={
          <Button variant="outline" size="sm">
            <UserCheck aria-hidden /> Existing client
          </Button>
        }
        schema={reviewSchema}
        action={setReview}
        defaults={{ conversationId, status: "EXISTING_CLIENT", clientId: client?.id ?? "" }}
        labels={client ? { [client.id]: client.name } : {}}
        submitLabel="Save"
        successMessage="Marked as existing client"
        groups={[{ fields: [{ name: "clientId", label: "Client record", type: "combo", source: "clients", full: true, hint: "Future messages from this number are recognised." }] }]}
      />
      <ActionButton
        variant="outline"
        size="sm"
        className="col-span-2"
        action={setReview}
        input={{ conversationId, status: "REJECTED", clientId: null }}
        successMessage="Rejected. No lead was created"
        confirm={{ title: "Reject this chat?", description: "It leaves the review list and no lead is created. The messages are kept, and you can review it again later.", label: "Reject" }}
      >
        <X aria-hidden /> Reject
      </ActionButton>
    </div>
  );
}

export function CategoryControl({ conversationId, category }: { conversationId: string; category: string }) {
  return (
    <div className="flex items-center gap-2">
      <StatusSelect id={conversationId} value={category} options={options(MESSAGE_CATEGORY)} action={({ id, status }) => setCategory({ conversationId: id, category: status })} label="Category" successMessage="Category saved" />
      <ActionButton variant="ghost" size="icon" aria-label="Read the messages again" title="Read the messages again" action={classifyAgain} input={{ conversationId }} successMessage={(data: { by: string }) => (data.by === "ai" ? "Read again by AI" : data.by === "rules" ? "Read again by keyword rules" : "There is nothing to read yet")}>
        <RefreshCw aria-hidden />
      </ActionButton>
    </div>
  );
}

export function ConversationReferralDialog({ conversationId, source, referral }: { conversationId: string; source: string; referral: { id: string; name: string } | null }) {
  return (
    <FormDialog
      title="Referral source"
      trigger={
        <Button variant="ghost" size="sm">
          Change
        </Button>
      }
      schema={conversationReferralSchema}
      action={setConversationReferral}
      defaults={{ conversationId, referralSource: source, referralId: referral?.id ?? "" }}
      labels={referral ? { [referral.id]: referral.name } : {}}
      submitLabel="Save source"
      successMessage="Source saved"
      groups={[
        {
          fields: [
            { name: "referralSource", label: "Came through", type: "select", options: options(REFERRAL_SOURCE), full: true },
            { name: "referralId", label: "Referral person", type: "combo", source: "referrals", full: true, show: (values) => values.referralSource === "REFERRAL_PERSON" },
          ],
        },
      ]}
    />
  );
}

export function ConversationNotes({ conversationId, notes }: { conversationId: string; notes: string }) {
  return <AutoForm key={conversationId} compact schema={conversationNotesSchema} action={saveConversationNotes} defaults={{ conversationId, notes }} submitLabel="Save notes" successMessage="Notes saved" groups={[{ fields: [{ name: "notes", label: "Notes", type: "textarea", rows: 3 }] }]} />;
}

export function NewChatDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      title="Add a chat by hand"
      description="Copy an enquiry from your phone so it goes through the same review. Nothing is sent."
      trigger={<Button variant="outline">Add chat by hand</Button>}
      schema={manualConversationSchema}
      action={startManualConversation}
      defaults={{ name: "", phone: "", body: "" }}
      submitLabel="Add chat"
      successMessage="Chat added"
      onSuccess={(data: { id: string }) => router.push(`/enquiries/whatsapp?c=${data.id}`)}
      groups={[
        {
          fields: [
            { name: "name", label: "Name" },
            { name: "phone", label: "WhatsApp number", type: "tel", required: true },
            { name: "body", label: "What they wrote", type: "textarea", rows: 6 },
          ],
        },
      ]}
    />
  );
}
