import { cookies } from "next/headers";
import { after } from "next/server";
import { GlobalSearch, NotificationBell, QuickAdd, UserMenu } from "@/components/shell/topbar";
import { PageProgress } from "@/components/shell/page-progress";
import { MobileMenu, Sidebar } from "@/components/shell/sidebar";
import { timeAgo } from "@/lib/dates";
import { ROLE } from "@/lib/labels";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { logError } from "@/server/errors";
import { checkDueIfStale } from "@/server/notifications/daily";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [jar, unread, recent, whatsapp] = await Promise.all([
    cookies(),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 12 }),
    db.whatsAppConversation.count({ where: { reviewStatus: "PENDING" } }),
  ]);
  after(() => checkDueIfStale().catch((error: unknown) => logError("due-checks", error)));
  const badges = { whatsapp };
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded-md bg-gold px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <PageProgress />
      <Sidebar initialCollapsed={jar.get("zbm_sidebar")?.value === "closed"} badges={badges} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background px-4 sm:gap-3 sm:px-6 lg:px-8">
          <MobileMenu badges={badges} />
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <QuickAdd />
            <NotificationBell unread={unread} items={recent.map((item) => ({ id: item.id, title: item.title, body: item.body, href: item.href, when: timeAgo(item.createdAt), unread: !item.readAt }))} />
            <UserMenu name={user.name} email={user.email} role={ROLE[user.role]} />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[90rem] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
