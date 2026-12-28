"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Combobox, type OptionSource } from "@/components/form/combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { Option } from "@/lib/labels";

export interface Filter {
  name: string;
  label: string;
  options?: Option[];
  source?: OptionSource;
  /** Name of the record already chosen, so it can be shown before the list loads. */
  current?: string | null;
}

/** Filters live in the address bar, so a filtered list can be bookmarked and the server does the work. */
export function Filters({ filters = [], search, range, keep = [] }: { filters?: Filter[]; search?: string; range?: boolean; keep?: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const query = params.get("q") ?? "";
  const [text, setText] = useState(query);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function update(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  function type(value: string) {
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update({ q: value.trim() || null }), 300);
  }

  const names = [...filters.map((filter) => filter.name), ...(search ? ["q"] : []), ...(range ? ["range", "from", "to"] : [])];
  const active = names.some((name) => params.get(name));
  const preset = params.get("range") ?? "";

  return (
    <div className="no-print mb-4 flex flex-wrap items-center gap-2" aria-busy={pending}>
      {search && (
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input type="search" value={text} onChange={(event) => type(event.target.value)} placeholder={search} aria-label={search} className="pl-9" />
        </div>
      )}
      {range && (
        <>
          <NativeSelect
            aria-label="Date range"
            value={preset}
            onChange={(value) => update(value === "custom" ? { range: "custom" } : { range: value || null, from: null, to: null })}
            options={[
              { value: "today", label: "Today" },
              { value: "week", label: "This week" },
              { value: "month", label: "This month" },
              { value: "year", label: "This year" },
              { value: "all", label: "All time" },
              { value: "custom", label: "Custom range" },
            ]}
            placeholder="Date range"
          />
          {preset === "custom" && (
            <span className="flex items-center gap-2">
              <Input type="date" aria-label="From" defaultValue={params.get("from") ?? ""} onChange={(event) => update({ from: event.target.value || null })} className="w-36" />
              <span className="text-faint">to</span>
              <Input type="date" aria-label="To" defaultValue={params.get("to") ?? ""} onChange={(event) => update({ to: event.target.value || null })} className="w-36" />
            </span>
          )}
        </>
      )}
      {filters.map((filter) =>
        filter.source ? (
          <Combobox
            key={filter.name}
            aria-label={filter.label}
            className="w-auto max-w-56"
            value={params.get(filter.name) ?? ""}
            onChange={(value) => update({ [filter.name]: value || null })}
            source={filter.source}
            currentLabel={filter.current ?? undefined}
            placeholder={filter.label}
          />
        ) : (
          <NativeSelect key={filter.name} aria-label={filter.label} value={params.get(filter.name) ?? ""} onChange={(value) => update({ [filter.name]: value || null })} options={filter.options ?? []} placeholder={filter.label} />
        ),
      )}
      {active && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setText("");
            const next = new URLSearchParams();
            for (const name of keep) if (params.get(name)) next.set(name, params.get(name)!);
            startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
          }}
        >
          <X aria-hidden /> Clear
        </Button>
      )}
    </div>
  );
}

export function NativeSelect({ value, onChange, options, placeholder, className, ...props }: { value: string; onChange: (value: string) => void; options: Option[]; placeholder?: string; className?: string; "aria-label": string }) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn("select-arrow h-9 max-w-full rounded-md border border-input bg-elevated pr-8 pl-3 text-base sm:max-w-56 md:text-sm", value ? "text-foreground" : "text-muted-foreground", className)}
      {...props}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Pagination({ page, pages, total, noun }: { page: number; pages: number; total: number; noun: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const link = (target: number) => {
    const next = new URLSearchParams(params);
    if (target > 1) next.set("page", String(target));
    else next.delete("page");
    return `${pathname}${next.size ? `?${next}` : ""}`;
  };
  if (!total) return null;
  return (
    <nav aria-label="Pages" className="no-print mt-4 flex items-center justify-between gap-4 text-sm text-muted-foreground">
      <p className="tnum">
        {total.toLocaleString("en-IN")} {noun}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link(page - 1)}>Previous</Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              Previous
            </Button>
          )}
          <span className="tnum">
            {page} of {pages}
          </span>
          {page < pages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link(page + 1)}>Next</Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              Next
            </Button>
          )}
        </div>
      )}
    </nav>
  );
}

export function ViewSwitch({ views, param = "view" }: { views: { value: string; label: string }[]; param?: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const active = params.get(param) ?? views[0]!.value;
  return (
    <div className="flex rounded-md border border-input p-0.5" role="group" aria-label="View">
      {views.map((view) => {
        const next = new URLSearchParams(params);
        next.delete("page");
        if (view === views[0]) next.delete(param);
        else next.set(param, view.value);
        return (
          <Link
            key={view.value}
            href={`${pathname}${next.size ? `?${next}` : ""}`}
            aria-current={active === view.value ? "true" : undefined}
            className={cn("rounded-[5px] px-3 py-1 text-sm", active === view.value ? "bg-hover text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {view.label}
          </Link>
        );
      })}
    </div>
  );
}
