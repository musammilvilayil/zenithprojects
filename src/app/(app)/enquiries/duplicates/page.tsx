import type { Metadata } from "next";
import { CopyCheck } from "lucide-react";
import { EmptyState, PageHeader, Panel, Tag, TextLink } from "@/components/common";
import { MergeButton } from "@/components/crm/lead-actions";
import { EnquiryTabs } from "@/components/crm/tabs";
import { formatDay } from "@/lib/dates";
import { code, LEAD_STATUS, LEAD_STATUS_TONE } from "@/lib/labels";
import { formatPhone } from "@/lib/text";
import { requireUser } from "@/server/auth/session";
import { duplicateReason } from "@/server/crm/service";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Possible duplicates" };

export default async function DuplicatesPage() {
  await requireUser("crm.manage");
  const leads = await db.lead.findMany({ where: { mergedIntoId: null, archivedAt: null }, orderBy: { number: "desc" }, take: 1500, include: { college: { select: { name: true } }, project: { select: { id: true } } } });
  const pairs: { a: (typeof leads)[number]; b: (typeof leads)[number]; reason: string; strong: boolean }[] = [];
  // Grouping by shared keys first keeps this quick; only leads that share something are compared.
  const buckets = new Map<string, typeof leads>();
  for (const lead of leads) for (const key of new Set([lead.phoneKey, lead.whatsappKey, lead.email, lead.collegeId].filter((value): value is string => !!value))) buckets.set(key, [...(buckets.get(key) ?? []), lead]);
  const seen = new Set<string>();
  for (const group of buckets.values()) {
    for (let i = 0; i < group.length && pairs.length < 100; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const [b, a] = [group[i]!, group[j]!];
        if (seen.has(`${a.id}:${b.id}`)) continue;
        seen.add(`${a.id}:${b.id}`);
        const match = duplicateReason(a, b);
        if (match) pairs.push({ a, b, ...match });
      }
    }
  }
  pairs.sort((x, y) => Number(y.strong) - Number(x.strong));

  return (
    <>
      <PageHeader title="Enquiries" description="Enquiries that look like the same person. Keep one and merge the other into it." />
      <EnquiryTabs active="duplicates" />
      {pairs.length ? (
        <ul className="flex flex-col gap-3">
          {pairs.map(({ a, b, reason, strong }) => (
            <li key={`${a.id}:${b.id}`}>
              <Panel title={reason} action={<Tag tone={strong ? "warning" : "neutral"}>{strong ? "Very likely" : "Check first"}</Tag>}>
                <div className="grid gap-4 sm:grid-cols-2">
                  {[a, b].map((lead, index) => {
                    const other = index ? a : b;
                    return (
                      <div key={lead.id} className="flex min-w-0 flex-col items-start gap-1.5">
                        <TextLink href={`/enquiries/${lead.id}`} className="font-medium">
                          {lead.clientName}
                        </TextLink>
                        <p className="text-xs text-muted-foreground">
                          {code("lead", lead.number)}, {formatDay(lead.enquiryDate)}
                          {lead.college && `, ${lead.college.name}`}
                        </p>
                        <p className="text-sm">{formatPhone(lead.phone ?? lead.whatsapp) || lead.email || "No contact details"}</p>
                        <Tag tone={LEAD_STATUS_TONE[lead.status]}>{LEAD_STATUS[lead.status]}</Tag>
                        {other.project ? <p className="text-xs text-faint">{code("lead", other.number)} already has a project, so it must be the one to keep.</p> : <MergeButton keepId={lead.id} keepName={code("lead", lead.number)} mergeId={other.id} mergeName={code("lead", other.number)} />}
                      </div>
                    );
                  })}
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border bg-surface">
          <EmptyState icon={CopyCheck} title="No duplicates found">
            Enquiries that share a phone number, email, or name and college are listed here.
          </EmptyState>
        </div>
      )}
    </>
  );
}
