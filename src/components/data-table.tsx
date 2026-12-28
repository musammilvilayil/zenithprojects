import Link from "next/link";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface Column<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  align?: "right";
  className?: string;
  /** On phones a row becomes a card: one title, then label and value pairs. */
  mobile?: "title" | "hidden";
}

/** A table on wide screens and a list of cards on phones. The title cell links to the record. */
export function DataTable<Row>({ columns, rows, rowKey, href, empty, caption, footer, muted }: {
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  href?: (row: Row) => string | null;
  empty: ReactNode;
  caption: string;
  footer?: ReactNode;
  muted?: (row: Row) => boolean;
}) {
  const listId = useId();
  if (!rows.length) return <div className="rounded-xl border bg-surface">{empty}</div>;
  const title = columns.find((column) => column.mobile === "title") ?? columns[0]!;
  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border bg-surface md:block">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              {columns.map((column) => (
                <th key={column.key} scope="col" className={cn("px-4 py-2.5 font-medium whitespace-nowrap", column.align === "right" && "text-right")}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const link = href?.(row);
              return (
                <tr key={rowKey(row)} className={cn("relative border-b transition-colors last:border-0", link && "hover:bg-elevated", muted?.(row) && "text-faint")}>
                  {columns.map((column) => (
                    <td key={column.key} className={cn("px-4 py-3 align-middle", column.align === "right" && "tnum text-right", column.className)}>
                      {link && column === title ? (
                        <Link href={link} className="font-medium after:absolute after:inset-0 after:content-['']">
                          {column.cell(row)}
                        </Link>
                      ) : (
                        column.cell(row)
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {footer && <tfoot className="border-t bg-elevated/50 font-medium">{footer}</tfoot>}
        </table>
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-surface md:hidden" aria-label={caption}>
        {rows.map((row) => {
          const link = href?.(row);
          const body = (
            <>
              <span id={`${listId}-${rowKey(row)}`} className="block text-sm font-medium break-words">
                {title.cell(row)}
              </span>
              <span className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
                {columns
                  .filter((column) => column !== title && column.mobile !== "hidden")
                  .map((column) => (
                    <span key={column.key} className="min-w-0">
                      <span className="block text-xs text-faint">{column.header}</span>
                      <span className="tnum block text-sm break-words">{column.cell(row)}</span>
                    </span>
                  ))}
              </span>
            </>
          );
          return (
            <li key={rowKey(row)} className={cn("relative px-4 py-3", muted?.(row) && "text-faint")}>
              {link && <Link href={link} className="absolute inset-0" aria-labelledby={`${listId}-${rowKey(row)}`} />}
              {body}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Keeps buttons and links inside a clickable row usable. */
export function RowActions({ children }: { children: ReactNode }) {
  return <div className="relative z-10 flex flex-wrap items-center gap-1 md:justify-end">{children}</div>;
}
