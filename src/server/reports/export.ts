import "server-only";
import writeXlsxFile, { type Cell } from "write-excel-file/node";
import { formatDay, formatTimestamp, fromDay } from "@/lib/dates";
import { toRupeeInput, toRupeeNumber } from "@/lib/money";
import { db } from "../db";
import { loadLogo, PdfWriter } from "../pdf/writer";
import { readBusiness } from "../settings";
import { showCell, type CellType, type CellValue, type ReportResult } from "./run";

export const REPORT_FORMATS = { csv: "text/csv; charset=utf-8", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf" } as const;
export type ReportFormat = keyof typeof REPORT_FORMATS;

/** A cell that starts with = + - or @ would run as a formula in Excel. Text gets a leading quote; numbers are left alone. */
export function csvCell(value: CellValue | undefined, type: CellType): string {
  if (value === null || value === undefined) return "";
  let text = type === "money" ? toRupeeInput(value as bigint) : type === "percent" ? String(Math.round((value as number) * 1000) / 10) : String(value);
  if (type === "text" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function reportCsv(report: ReportResult): Uint8Array {
  const unit = (type: CellType) => (type === "money" ? " (INR)" : type === "percent" ? " (%)" : "");
  const lines = [
    report.columns.map((column) => csvCell(column.label + unit(column.type), "text")).join(","),
    ...report.rows.map((row) => report.columns.map((column) => csvCell(row.cells[column.key], column.type)).join(",")),
  ];
  // The byte-order mark makes Excel read the file as UTF-8.
  return new TextEncoder().encode(`\ufeff${lines.join("\r\n")}\r\n`);
}

export async function reportXlsx(report: ReportResult): Promise<Uint8Array> {
  const cell = (value: CellValue | undefined, type: CellType, bold = false): Cell => {
    const style = bold ? { fontWeight: "bold" as const, topBorderStyle: "thin" as const } : {};
    if (value === null || value === undefined) return bold ? { value: "", ...style } : null;
    if (type === "money") return { value: toRupeeNumber(value as bigint), type: Number, format: "#,##0.00", ...style };
    if (type === "percent") return { value: value as number, type: Number, format: "0.0%", ...style };
    if (type === "number") return { value: value as number, type: Number, ...style };
    if (type === "date") return { value: fromDay(value as string), type: Date, format: "dd mmm yyyy", ...style };
    return { value: String(value), type: String, ...style };
  };
  const { columns, rows, totals } = report;
  const data: Cell[][] = [
    [{ value: report.title, fontWeight: "bold", fontSize: 14 }],
    [{ value: subtitle(report), textColor: "#6B6B74" }],
    [],
    columns.map((column) => ({ value: column.type === "money" ? `${column.label} (₹)` : column.label, fontWeight: "bold", backgroundColor: "#F2EFE4", align: column.type === "text" || column.type === "date" ? ("left" as const) : ("right" as const) })),
    ...rows.map((row) => columns.map((column) => cell(row.cells[column.key], column.type))),
    ...(totals ? [columns.map((column, index) => (index === 0 ? { value: "Total", fontWeight: "bold" as const, topBorderStyle: "thin" as const } : cell(totals[column.key], column.type, true)))] : []),
  ];
  const buffer = await writeXlsxFile(data, {
    sheet: report.title.slice(0, 31),
    stickyRowsCount: 4,
    columns: columns.map((column) => ({ width: Math.round((column.type === "text" ? 18 : 15) * (column.width ?? 1)) })),
  }).toBuffer();
  return new Uint8Array(buffer);
}

export async function reportPdf(report: ReportResult): Promise<Uint8Array> {
  const business = await readBusiness(db);
  const writer = await PdfWriter.create({ title: report.title, author: business.name, landscape: report.columns.length > 5, margin: 40 });
  await writer.letterhead({ logo: await loadLogo(), name: business.name, tagline: [business.phone, business.email].filter(Boolean).join("  ·  ") || null });
  writer.text(report.title, { size: 16, bold: true });
  writer.muted(subtitle(report));
  writer.space(8);
  for (const item of report.summary) writer.text(`${item.label}: ${item.value}`, { size: 9.5 });
  if (report.summary.length) writer.space(6);
  if (report.rows.length) {
    writer.table(
      report.columns.map((column) => ({ label: column.label, width: column.width ?? 1, align: column.type === "text" || column.type === "date" ? "left" : "right" })),
      report.rows.map((row) => report.columns.map((column) => showCell(row.cells[column.key], column.type))),
      { totals: report.totals ? report.columns.map((column, index) => (index === 0 ? "Total" : column.key in report.totals! ? showCell(report.totals![column.key], column.type) : "")) : null },
    );
  } else writer.muted("There are no records for these filters.", 10.5);
  if (report.note) {
    writer.space(10);
    writer.muted(report.note);
  }
  return writer.finish(`${business.name}. Created ${formatTimestamp(new Date())}`);
}

function subtitle(report: ReportResult): string {
  const { from, to } = report.range;
  const dates = report.range.preset === "custom" || !from || !to ? report.range.label : `${report.range.label}: ${formatDay(from)} to ${formatDay(to)}`;
  return [dates, ...report.filters].join("  ·  ");
}

export const exportReport = (report: ReportResult, format: ReportFormat) => (format === "csv" ? reportCsv(report) : format === "xlsx" ? reportXlsx(report) : reportPdf(report));
