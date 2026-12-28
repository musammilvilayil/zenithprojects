import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { markNotificationsRead } from "@/actions/settings";
import { EmptyState, LinkButton, PageHeader, Tag, TextLink } from "@/components/common";
import { Filters, Pagination } from "@/components/filters";
import { ActionButton } from "@/components/form/dialogs";
import { formatTimestamp } from "@/lib/dates";
import { NOTIFICATION_TYPE, options } from "@/lib/labels";
import { readPage, type Search } from "@/server/list";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const params = await searchParams;
  const type = params.type && params.type in NOTIFICATION_TYPE ? (params.type as keyof typeof NOTIFICATION_TYPE) : undefined;
  const where = { userId: user.id, ...(type ? { type } : {}), ...(params.show === "unread" ? { readAt: null } : {}) };
  const { page, skip, take, pages } = readPage(params, await db.notification.count({ where }));
  const [items, total, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    db.notification.count({ where }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return (
    <>
      <PageHeader title="Notifications" description={unread ? `${unread} unread` : "You have read everything."}>
        <LinkButton href="/settings/notifications" variant="outline">
          Choose what you receive
        </LinkButton>
        {unread > 0 && (
          <ActionButton action={markNotificationsRead} input={{}} successMessage="All marked as read">
            Mark all as read
          </ActionButton>
        )}
      </PageHeader>
      <Filters
        filters={[
          { name: "type", label: "Type", options: options(NOTIFICATION_TYPE) },
          { name: "show", label: "Read and unread", options: [{ value: "unread", label: "Unread only" }] },
        ]}
      />
      <div className="rounded-xl border bg-surface">
        {items.length ? (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                <Tag tone={item.readAt ? "neutral" : "accent"}>{NOTIFICATION_TYPE[item.type]}</Tag>
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-words">{item.href ? <TextLink href={item.href}>{item.title}</TextLink> : item.title}</p>
                  {item.body && <p className="text-xs text-muted-foreground">{item.body}</p>}
                </div>
                <time className="text-xs whitespace-nowrap text-faint">{formatTimestamp(item.createdAt)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Bell} title="No notifications here">
            New enquiries, payments, deadlines and follow-ups appear here as they happen.
          </EmptyState>
        )}
      </div>
      <Pagination page={page} pages={pages} total={total} noun="notifications" />
    </>
  );
}
