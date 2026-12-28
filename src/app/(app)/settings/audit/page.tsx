import type { Metadata } from "next";
import { ActivityList } from "@/components/activity-list";
import { PageHeader, Panel } from "@/components/common";
import { Filters, Pagination } from "@/components/filters";
import { SettingsTabs } from "@/components/settings/tabs";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayStart, resolveRange } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { contains, readPage, type Search } from "@/server/list";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser("audit.view");
  const params = await searchParams;
  const range = resolveRange(params, "all");
  const q = params.q?.trim();
  const where: Prisma.ActivityLogWhereInput = {
    ...(range.from || range.to ? { createdAt: { ...(range.from ? { gte: dayStart(range.from) } : {}), ...(range.to ? { lt: dayStart(addDays(range.to, 1)) } : {}) } } : {}),
    ...(params.user ? { userId: params.user } : {}),
    ...(params.entity ? { entity: params.entity } : {}),
    ...(q ? { summary: contains(q) } : {}),
  };
  const [total, users, entities] = await Promise.all([db.activityLog.count({ where }), db.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }), db.activityLog.findMany({ distinct: ["entity"], select: { entity: true }, orderBy: { entity: "asc" } })]);
  const { page, pages, skip, take } = readPage(params, total, 50);
  const items = await db.activityLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { user: { select: { name: true } } } });
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs active="audit" role={user.role} />
      <Filters
        search="Search what happened"
        range
        filters={[
          { name: "user", label: "Everyone", options: users.map((item) => ({ value: item.id, label: item.name })) },
          { name: "entity", label: "Every kind of record", options: entities.map(({ entity }) => ({ value: entity, label: entity.replace(/([a-z])([A-Z])/g, "$1 $2") })) },
        ]}
      />
      <Panel>
        <ActivityList items={items} empty="Entries cannot be edited or deleted, by anyone." />
      </Panel>
      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "entry" : "entries"} />
    </>
  );
}
