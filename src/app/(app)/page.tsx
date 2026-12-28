import type { Metadata } from "next";
import { CircleCheck, Plus } from "lucide-react";
import Link from "next/link";
import { BarList } from "@/components/charts/bar-list";
import { SeriesChart } from "@/components/charts/series-chart";
import { EmptyState, Fold, LinkButton, Money, PageHeader, Panel, Stat, Tag, TextLink } from "@/components/common";
import { Filters } from "@/components/filters";
import { Deadline } from "@/components/projects/list";
import { cn } from "@/lib/cn";
import { formatDay, relativeDay, resolveRange, timeAgo, toDay, today } from "@/lib/dates";
import { PRIORITY, PRIORITY_TONE, PROJECT_STATUS } from "@/lib/labels";
import { formatMoney, toRupeeNumber } from "@/lib/money";
import { requireUser } from "@/server/auth/session";
import { getAttention, getDashboard } from "@/server/dashboard";
import type { Search } from "@/server/list";

export const metadata: Metadata = { title: "Dashboard" };

const DOT = { danger: "bg-danger", warning: "bg-warning", info: "bg-info" };
const URGENCY = { danger: "Urgent", warning: "Soon", info: "Open" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("finance.view");
  const params = await searchParams;
  const range = resolveRange(params, "month");
  const [attention, data] = await Promise.all([getAttention(), getDashboard(range)]);
  const { totals, projects, enquiries } = data;
  const query = new URLSearchParams(Object.entries({ range: params.range, from: params.from, to: params.to }).filter((entry): entry is [string, string] => !!entry[1]));
  const within = (path: string) => `${path}${path.includes("?") ? "&" : "?"}${query.size ? query : "range=month"}`;
  const conversion = enquiries.total ? Math.round((enquiries.confirmed / enquiries.total) * 100) : null;
  return (
    <>
      <PageHeader title="Dashboard" description={formatDay(today(), "long")}>
        <LinkButton href="/enquiries/new">
          <Plus aria-hidden /> New enquiry
        </LinkButton>
      </PageHeader>

      <div className="mb-8 grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Needs attention today">
          {attention.length ? (
            <ul className="divide-y">
              {attention.map((item) => (
                <li key={item.key} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <span className={cn("size-2 shrink-0 rounded-full", DOT[item.tone])} aria-hidden />
                  <span className="sr-only">{URGENCY[item.tone]}:</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.detail}</p>
                  </div>
                  <LinkButton href={item.href} variant="outline" size="sm">
                    {item.action}
                  </LinkButton>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={CircleCheck} title="Nothing is waiting">
              Late payments, deadlines, follow-ups and WhatsApp reviews show up here.
            </EmptyState>
          )}
        </Panel>
        <Panel title="Next deadlines" action={<TextLink href="/projects?status=OPEN" className="text-xs">All open projects</TextLink>}>
          {data.deadlines.length ? (
            <ul className="divide-y">
              {data.deadlines.map((project) => (
                <li key={project.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <Link href={`/projects/${project.id}`} className="block truncate text-sm font-medium hover:underline">
                      {project.name}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      {project.client.name}, {PROJECT_STATUS[project.status].toLowerCase()}
                    </p>
                  </div>
                  {(project.priority === "URGENT" || project.priority === "HIGH") && <Tag tone={PRIORITY_TONE[project.priority]}>{PRIORITY[project.priority]}</Tag>}
                  <span className="shrink-0 text-xs">
                    <Deadline deadline={project.deadline} status={project.status} warnDays={data.warnDays} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No open project has a deadline yet.</p>
          )}
        </Panel>
      </div>

      <div className="flex flex-wrap items-center gap-x-3">
        <h2 className="mb-4 text-base font-semibold">{range.label}</h2>
        <Filters range />
      </div>

      <section aria-label="Money" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Payments received" value={<Money value={totals.collected} />} hint="Money actually collected" href={within("/finance/payments")} />
        <Stat label="Expenses" value={<Money value={totals.expenses} />} hint={totals.generalExpenses > 0n ? `${formatMoney(totals.generalExpenses)} not tied to a project` : undefined} href={within("/expenses")} />
        <Stat label="Net project profit" value={<Money value={totals.projectProfit} signed />} hint="Collected, less costs and commission" href={within("/reports/net-project-profit")} />
        <Stat label="Outstanding receivables" value={<Money value={totals.outstanding} />} hint={data.outstandingNote} tone={totals.outstanding > 0n ? "warning" : undefined} href="/finance/due" />
      </section>

      <div className="mb-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Money in and out by month" action={<TextLink href="/reports/monthly-revenue" className="text-xs">See the figures</TextLink>}>
          {data.trend.some((month) => month.collected || month.expenses) ? (
            <SeriesChart kind="bar" money label="Payments received and expenses by month" x="month" data={data.trend} series={[{ key: "collected", label: "Payments received" }, { key: "expenses", label: "Expenses" }]} />
          ) : (
            <EmptyState title="No payments or expenses yet">The chart starts with the first payment or expense you record.</EmptyState>
          )}
        </Panel>
        <Panel title="Projects by status">
          {projects.statuses.length ? <BarList label="Projects by status" items={projects.statuses.map((item) => ({ key: item.status, label: item.label, value: item.count, href: `/projects?status=${item.status}` }))} /> : <EmptyState title="No projects yet">Confirm an enquiry to start one.</EmptyState>}
        </Panel>
      </div>

      <Fold label="More figures and recent activity">
        <section aria-label="More money figures" className="mt-4 mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Agreed value, new projects" value={<Money value={totals.agreed} />} hint="Promised, not received" href={within("/projects")} />
          <Stat label="Referral commission" value={<Money value={totals.commissionApproved} />} hint={`${formatMoney(totals.commissionOutstanding)} still to pay`} href="/finance/commissions" />
          {totals.partners.map((partner) => (
            <Stat key={partner.partnerId} label={`${partner.name}'s share`} value={<Money value={partner.projectShare} signed />} hint={`${formatMoney(data.standing.partners.find((item) => item.partnerId === partner.partnerId)?.pending ?? 0n)} not withdrawn`} href={within("/partners")} />
          ))}
        </section>
        <section aria-label="Work" className="mb-6 rounded-xl border bg-surface">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border sm:grid-cols-4 xl:grid-cols-7">
            {[
              { label: "Enquiries", value: enquiries.total, href: within("/enquiries") },
              { label: "New leads", value: enquiries.fresh, href: within("/enquiries?status=NEW") },
              { label: "Confirmed projects", value: projects.confirmed, href: within("/projects") },
              { label: "Completed projects", value: projects.completed, href: within("/reports/project-completion") },
              { label: "Active now", value: projects.active, href: "/projects?status=OPEN" },
              { label: "Overdue now", value: projects.overdue, href: "/projects?due=overdue", tone: projects.overdue ? "text-danger" : "" },
              { label: `Due in ${data.warnDays} days`, value: projects.upcoming, href: "/projects?due=soon", tone: projects.upcoming ? "text-warning" : "" },
            ].map((item) => (
              <div key={item.label} className="relative flex grow flex-col-reverse justify-end bg-surface px-4 py-3 last:col-span-2 hover:bg-elevated sm:last:col-span-1">
                <dt className="text-xs text-muted-foreground">
                  <Link href={item.href} className="after:absolute after:inset-0">
                    {item.label}
                  </Link>
                </dt>
                <dd className={cn("tnum text-lg font-semibold", item.tone)}>{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="mb-5 grid items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">
          <Panel title="Enquiry conversion" action={<TextLink href={within("/reports/lead-conversion")} className="text-xs">By source</TextLink>}>
            {conversion === null ? (
              <p className="text-sm text-muted-foreground">No enquiries in this period.</p>
            ) : (
              <>
                <p className="mb-4 text-sm text-muted-foreground">
                  <span className="tnum text-xl font-semibold text-foreground">{conversion}%</span> of enquiries became projects
                </p>
                <BarList
                  label="Enquiries in this period"
                  items={[
                    { key: "all", label: "Received", value: enquiries.total, href: within("/enquiries") },
                    { key: "confirmed", label: "Confirmed", value: enquiries.confirmed, href: within("/enquiries?status=CONFIRMED") },
                    { key: "lost", label: "Lost or rejected", value: enquiries.lost },
                  ]}
                />
              </>
            )}
          </Panel>
          <Panel title="Referral performance" action={<TextLink href={within("/reports/referral-performance")} className="text-xs">Full report</TextLink>}>
            {data.referrals.length ? <BarList label="Agreed value by referral person" items={data.referrals.map((person) => ({ key: person.id, label: `${person.name} (${person.projects})`, value: toRupeeNumber(person.agreed), shown: formatMoney(person.agreed), href: `/referrals/${person.id}` }))} /> : <p className="text-sm text-muted-foreground">No referred projects in this period.</p>}
          </Panel>
          <Panel title="Follow-ups" action={<TextLink href="/enquiries" className="text-xs">All enquiries</TextLink>} className="lg:col-span-2 xl:col-span-1">
            {data.followUps.length ? (
              <ul className="divide-y">
                {data.followUps.map((item) => (
                  <li key={item.id} className="flex items-baseline gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <Link href={`/enquiries/${item.lead.id}`} className="text-sm font-medium hover:underline">
                        {item.lead.clientName}
                      </Link>
                      {item.note && <p className="truncate text-xs text-muted-foreground">{item.note}</p>}
                    </div>
                    <span className={cn("shrink-0 text-xs", toDay(item.dueOn) < today() ? "text-danger" : toDay(item.dueOn) === today() ? "text-warning" : "text-muted-foreground")}>{relativeDay(toDay(item.dueOn))}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No follow-ups are planned. Add one from any enquiry.</p>
            )}
          </Panel>
        </div>

        <div className="grid items-start gap-5 xl:grid-cols-2">
          <Panel title="Recent transactions" action={<TextLink href="/finance/ledger" className="text-xs">Open ledger</TextLink>}>
            {data.transactions.length ? (
              <ul className="divide-y">
                {data.transactions.map((item) => (
                  <li key={item.id} className="flex items-baseline gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{item.description}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {formatDay(item.occurredOn)}
                        {item.isReversal && ", reversal"}
                      </p>
                    </div>
                    <Money value={item.amountPaise} signed className="shrink-0 text-sm font-medium" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Payments, expenses, commission and withdrawals appear here.</p>
            )}
          </Panel>
          <Panel title="Recent activity" action={<TextLink href="/settings/audit" className="text-xs">Audit log</TextLink>}>
            {data.activity.length ? (
              <ul className="divide-y">
                {data.activity.map((item) => (
                  <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-sm break-words">{item.summary}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.user?.name ?? "System"}, {timeAgo(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">What each of you does in the app is listed here.</p>
            )}
          </Panel>
        </div>
      </Fold>
    </>
  );
}
