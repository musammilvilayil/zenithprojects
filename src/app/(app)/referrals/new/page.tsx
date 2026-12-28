import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { ReferralForm } from "@/components/crm/people-forms";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "New referral person" };

export default async function NewReferralPage() {
  await requireUser("crm.manage");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New referral person" back={{ href: "/referrals", label: "Referrals" }} />
      <ReferralForm defaults={{ name: "", phone: "", email: "", type: "INDIVIDUAL", college: "", status: "ACTIVE", commissionType: "PERCENTAGE", rate: "", fixed: "", basis: "AGREED_AMOUNT", notes: "" }} />
    </div>
  );
}
