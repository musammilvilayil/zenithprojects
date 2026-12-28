import { EmptyState } from "@/components/common";
import type { ActivityLog } from "@/generated/prisma/client";
import { formatTimestamp } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

type Entry = ActivityLog & { user: { name: string } | null };

const words = (key: string) => key.replace(/(Paise|Bps)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase()).toLowerCase();
const HIDDEN = /Key$|^id$|updatedAt|createdAt|Id$/;

function show(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (key.endsWith("Paise")) return formatMoney(BigInt(value as string));
  if (key.endsWith("Bps")) return `${Number(value) / 100}%`;
  if (typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value)) return value.slice(0, 10);
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** The audit trail: who did what, when, and the values before and after. */
export function ActivityList({ items, empty }: { items: Entry[]; empty: string }) {
  if (!items.length) return <EmptyState title="Nothing recorded yet">{empty}</EmptyState>;
  return (
    <ol className="divide-y">
      {items.map((item) => {
        const before = (item.before ?? {}) as Record<string, unknown>;
        const after = (item.after ?? {}) as Record<string, unknown>;
        const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !HIDDEN.test(key));
        const changed = item.before && item.after ? keys : [];
        return (
          <li key={item.id} className="grid gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <div className="text-xs text-faint">
              <time>{formatTimestamp(item.createdAt)}</time>
              <span className="block">{item.user?.name ?? "System"}</span>
            </div>
            <div className="min-w-0">
              <p className="text-sm break-words">{item.summary}</p>
              {changed.length > 0 && (
                <details className="mt-1 text-xs text-muted-foreground">
                  <summary className="w-fit hover:text-foreground">
                    {changed.length} {changed.length === 1 ? "change" : "changes"}
                  </summary>
                  <ul className="mt-1.5 space-y-1">
                    {changed.map((key) => (
                      <li key={key} className="break-words">
                        <span className="text-faint">{words(key)}:</span> {show(key, before[key])} → {show(key, after[key])}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
