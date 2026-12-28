import Link from "next/link";

export interface BarItem {
  key: string;
  label: string;
  value: number;
  /** What to print beside the bar. The number itself is used when left out. */
  shown?: string;
  href?: string;
}

/** Sideways bars in plain HTML: every value is printed, so no tooltip is needed. */
export function BarList({ items, label }: { items: BarItem[]; label: string }) {
  const top = Math.max(...items.map((item) => item.value), 1);
  return (
    <ul aria-label={label} className="space-y-3">
      {items.map((item) => {
        const body = (
          <>
            <span className="flex justify-between gap-3 text-sm">
              <span className="min-w-0 truncate group-hover:underline">{item.label}</span>
              <span className="tnum shrink-0 text-muted-foreground">{item.shown ?? item.value}</span>
            </span>
            <span className="mt-1 block h-2 rounded-r bg-chart-1" style={{ width: `${Math.max((item.value / top) * 100, item.value ? 1.5 : 0)}%` }} aria-hidden />
          </>
        );
        return (
          <li key={item.key}>
            {item.href ? (
              <Link href={item.href} className="group block">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
