"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

export function LinkTabs({ items, active, label }: { items: { key: string; label: string; href: string; count?: number }[]; active: string; label: string }) {
  const nav = useRef<HTMLElement>(null);
  // On a phone the row scrolls sideways, so bring the open tab into view.
  useEffect(() => {
    const row = nav.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab) row.scrollLeft += tab.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - tab.offsetWidth) / 2;
  }, [active]);
  return (
    <nav ref={nav} aria-label={label} className="no-print -mx-4 mb-5 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-5">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={item.key === active ? "page" : undefined}
              className={cn("-mb-px flex items-center gap-1.5 border-b-2 py-2.5 text-sm transition-colors", item.key === active ? "border-gold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {item.label}
              {!!item.count && <span className="tnum rounded bg-elevated px-1.5 text-xs text-muted-foreground">{item.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
