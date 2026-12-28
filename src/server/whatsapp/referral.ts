import "server-only";
import type { ReferralSource } from "@/generated/prisma/client";
import { nameKey } from "@/lib/text";
import type { Db } from "../db";

export interface ReferralFinding {
  source: ReferralSource;
  referralId: string | null;
  /** Why, in words. Shown beside the result so a person can judge it. */
  evidence: string | null;
}

const UNKNOWN: ReferralFinding = { source: "UNKNOWN", referralId: null, evidence: null };

/**
 * Where an enquiry came from, based only on facts: a saved number, an ad
 * attached by Meta, or a name that matches one referral person. Anything else
 * stays Unknown.
 */
export async function detectReferral(
  client: Db,
  input: { phoneKey: string | null; isClient: boolean; ad: { headline?: string; source_type?: string; source_url?: string } | null | undefined; mentionedName: string | null },
): Promise<ReferralFinding> {
  if (input.phoneKey) {
    const person = await client.referral.findFirst({ where: { phoneKey: input.phoneKey }, select: { id: true, name: true } });
    if (person) return { source: "REFERRAL_PERSON", referralId: person.id, evidence: `Sent from ${person.name}'s saved number` };
  }
  if (input.mentionedName) {
    const key = nameKey(input.mentionedName);
    const people = (await client.referral.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true } })).filter((person) => nameKey(person.name) === key);
    if (people.length === 1) return { source: "REFERRAL_PERSON", referralId: people[0]!.id, evidence: `The message says “${input.mentionedName}” referred them` };
  }
  if (input.ad) {
    const name = input.ad.headline ?? input.ad.source_url ?? "no headline";
    return { source: "CAMPAIGN", referralId: null, evidence: `Opened from a Meta ${input.ad.source_type ?? "ad"}: ${name}` };
  }
  if (input.isClient) return { source: "EXISTING_CLIENT", referralId: null, evidence: "The number belongs to a saved client" };
  if (input.mentionedName) return { ...UNKNOWN, evidence: `The message mentions “${input.mentionedName}”, who is not in your referral list` };
  return UNKNOWN;
}
