"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * A thin bar at the top while the next page is on its way. The current page
 * stays in place until the new one is ready, and the bar only shows if that
 * takes longer than a moment (see .page-progress in globals.css).
 */
export function PageProgress() {
  const here = `${usePathname()}?${useSearchParams()}`;
  const [seen, setSeen] = useState(here);
  const [pending, setPending] = useState(false);
  if (seen !== here) {
    setSeen(here);
    setPending(false);
  }

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin || link.pathname.startsWith("/api/")) return;
      if (link.pathname + link.search !== location.pathname + location.search) setPending(true);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(false), 20_000);
    return () => clearTimeout(timer);
  }, [pending]);

  if (!pending) return null;
  return (
    <div role="status" className="page-progress">
      <span className="sr-only">Loading the page</span>
    </div>
  );
}
