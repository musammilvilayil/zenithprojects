import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/common";
import { REPORTS } from "@/lib/reports";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  await requireUser("reports.view");
  const groups = Map.groupBy(Object.entries(REPORTS), ([, report]) => report.group);
  return (
    <>
      <PageHeader title="Reports" description="Every figure uses the same calculations as the dashboard. Each report can be saved as PDF, Excel or CSV." />
      <div className="grid gap-x-8 gap-y-7 lg:grid-cols-2">
        {[...groups].map(([group, reports]) => (
          <section key={group}>
            <h2 className="mb-2 text-sm font-semibold">{group}</h2>
            <ul className="divide-y rounded-xl border bg-surface">
              {reports.map(([key, report]) => (
                <li key={key}>
                  <Link href={`/reports/${key}`} className="flex items-center gap-3 px-4 py-3 hover:bg-elevated">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{report.title}</span>
                      <span className="block text-xs text-muted-foreground">{report.description}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
