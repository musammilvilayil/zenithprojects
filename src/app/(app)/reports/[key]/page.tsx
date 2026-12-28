import type { Metadata } from "next";
import { ChartColumn, Download } from "lucide-react";
import { notFound } from "next/navigation";
import { EmptyState, LinkButton, Money, PageHeader, Panel, Stat } from "@/components/common";
import { SeriesChart } from "@/components/charts/series-chart";
import { DataTable, type Column } from "@/components/data-table";
import { Filters } from "@/components/filters";
import { options, PROJECT_CATEGORY, PROJECT_STATUS } from "@/lib/labels";
import { toRupeeNumber } from "@/lib/money";
import { isReportKey, REPORTS } from "@/lib/reports";
import { requireUser } from "@/server/auth/session";
import { partnerOptions } from "@/server/crm/view";
import { db } from "@/server/db";
import type { Search } from "@/server/list";
import { reportParamsSchema, runReport, showCell, type ReportColumn, type ReportRow } from "@/server/reports/run";

interface Props {
  params: Promise<{ key: string }>;
  searchParams: Promise<Search>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params;
  return { title: isReportKey(key) ? REPORTS[key].title : "Report" };
}

function cell(row: ReportRow["cells"], column: ReportColumn) {
  const value = row[column.key];
  if (column.type === "money" && typeof value === "bigint") return <Money value={value} />;
  const shown = showCell(value, column.type);
  return shown === "—" ? <span className="text-faint">—</span> : shown;
}

export default async function ReportPage({ params, searchParams }: Props) {
  await requireUser("reports.view");
  const { key } = await params;
  if (!isReportKey(key)) notFound();
  const search = reportParamsSchema.parse(await searchParams);
  const [report, partners, college, referral] = await Promise.all([
    runReport(key, search),
    partnerOptions(),
    search.college ? db.college.findUnique({ where: { id: search.college }, select: { name: true } }) : null,
    search.referral ? db.referral.findUnique({ where: { id: search.referral }, select: { name: true } }) : null,
  ]);
  const query = new URLSearchParams(Object.entries(search).filter((entry): entry is [string, string] => !!entry[1]));
  const file = (format: string) => `/api/reports/${key}?${new URLSearchParams([...query, ["format", format]])}`;
  const { chart } = report;
  const sideways = !!chart && chart.x !== "month";
  const first = report.columns[0]!;
  const numeric = (column: ReportColumn) => column.type === "money" || column.type === "number" || column.type === "percent";
  const columns: Column<ReportRow>[] = report.columns.map((column) => ({
    key: column.key,
    header: column.label,
    ...(numeric(column) ? { align: "right" as const } : {}),
    ...(column === first ? { mobile: "title" as const, className: "min-w-44" } : {}),
    cell: (row) => cell(row.cells, column),
  }));
  return (
    <>
      <PageHeader title={report.title} description={report.description} back={{ href: "/reports", label: "Reports" }}>
        {(["pdf", "xlsx", "csv"] as const).map((format) => (
          <LinkButton key={format} href={file(format)} external variant="outline">
            <Download aria-hidden /> {format === "xlsx" ? "Excel" : format.toUpperCase()}
          </LinkButton>
        ))}
      </PageHeader>
      <Filters
        range
        filters={[
          { name: "college", label: "College", source: "colleges", current: college?.name },
          { name: "referral", label: "Referral", source: "referrals", current: referral?.name },
          { name: "category", label: "Category", options: options(PROJECT_CATEGORY) },
          { name: "status", label: "Project status", options: options(PROJECT_STATUS) },
          { name: "partner", label: "Both partners", options: partners },
        ]}
      />
      <p className="mb-4 text-sm text-muted-foreground">{[report.range.label, ...report.filters].join(", ")}</p>
      {report.summary.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {report.summary.map((item) => (
            <Stat key={item.label} label={item.label} value={item.value} />
          ))}
        </div>
      )}
      {chart && report.rows.length > 0 && (
        <Panel className="mb-5">
          <SeriesChart
            label={report.title}
            kind={chart.kind}
            x={chart.x}
            series={chart.series}
            money={chart.money}
            sideways={sideways}
            data={(sideways ? report.rows.slice(0, 12) : report.rows).map((row) => ({
              [chart.x]: String(row.cells[chart.x] ?? ""),
              ...Object.fromEntries(chart.series.map((series) => [series.key, typeof row.cells[series.key] === "bigint" ? toRupeeNumber(row.cells[series.key] as bigint) : Number(row.cells[series.key] ?? 0)])),
            }))}
          />
          {sideways && report.rows.length > 12 && <p className="mt-2 text-xs text-faint">The first 12 are drawn. All {report.rows.length} are in the table.</p>}
        </Panel>
      )}
      <DataTable
        caption={report.title}
        rows={report.rows}
        rowKey={(row) => String(report.rows.indexOf(row))}
        href={(row) => row.href ?? null}
        columns={columns}
        empty={<EmptyState icon={ChartColumn} title="Nothing to report">No records match this period and these filters.</EmptyState>}
        footer={
          report.totals && (
            <tr className="border-t bg-elevated font-medium">
              {report.columns.map((column, index) => (
                <td key={column.key} className={`px-4 py-3 ${numeric(column) ? "tnum text-right" : ""}`}>
                  {index === 0 ? "Total" : report.totals![column.key] === undefined ? "" : cell(report.totals!, column)}
                </td>
              ))}
            </tr>
          )
        }
      />
      {report.note && <p className="mt-4 max-w-prose text-xs text-muted-foreground">{report.note}</p>}
    </>
  );
}
