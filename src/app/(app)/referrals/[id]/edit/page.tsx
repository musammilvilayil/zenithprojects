import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common";
import { ReferralForm } from "@/components/crm/people-forms";
import { toRupeeInput } from "@/lib/money";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Edit referral person" };

export default async function EditReferralPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("crm.manage");
  const { id } = await params;
  const referral = await db.referral.findUnique({ where: { id }, include: { college: true, rules: { where: { endsAt: null }, take: 1 } } });
  if (!referral) notFound();
  const rule = referral.rules[0];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${referral.name}`} back={{ href: `/referrals/${id}`, label: "Back to referral person" }} />
      <ReferralForm
        id={id}
        labels={referral.college ? { [referral.college.id]: referral.college.name } : {}}
        defaults={{
          name: referral.name,
          phone: referral.phone ?? "",
          email: referral.email ?? "",
          type: referral.type,
          college: referral.collegeId ?? "",
          status: referral.status,
          commissionType: rule?.type ?? "PERCENTAGE",
          rate: rule?.rateBps === null || rule?.rateBps === undefined ? "" : String(rule.rateBps / 100),
          fixed: toRupeeInput(rule?.fixedPaise),
          basis: rule?.basis ?? "AGREED_AMOUNT",
          notes: referral.notes ?? "",
        }}
      />
    </div>
  );
}
