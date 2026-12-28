import { today } from "@/lib/dates";
import { isReportKey } from "@/lib/reports";
import { authorize } from "@/server/auth/session";
import { notFound } from "@/server/errors";
import { exportReport, REPORT_FORMATS, type ReportFormat } from "@/server/reports/export";
import { reportParamsSchema, runReport } from "@/server/reports/run";
import { attachment, respond } from "@/server/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  return respond(async () => {
    await authorize("reports.view");
    const { key } = await params;
    if (!isReportKey(key)) throw notFound("That report");
    const query = Object.fromEntries([...new URL(request.url).searchParams].filter(([, value]) => value));
    const format: ReportFormat = query.format && query.format in REPORT_FORMATS ? (query.format as ReportFormat) : "csv";
    const report = await runReport(key, reportParamsSchema.parse(query));
    const bytes = await exportReport(report, format);
    return new Response(bytes as BodyInit, {
      headers: { "Content-Type": REPORT_FORMATS[format], "Content-Disposition": attachment(`${key}-${today()}.${format}`), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  });
}
