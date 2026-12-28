import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Tone } from "@/lib/labels";
import { formatMoney, type Paise } from "@/lib/money";

const TONES: Record<Tone, string> = {
  neutral: "bg-elevated text-muted-foreground",
  info: "bg-info-soft text-info",
  accent: "bg-gold-soft text-gold",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

export function Tag({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) {
  return <span className={cn("inline-flex w-fit items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONES[tone], className)} {...props} />;
}

export function PageHeader({ title, description, children, back, meta }: { title: ReactNode; description?: ReactNode; children?: ReactNode; back?: { href: string; label: string }; meta?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-block text-sm text-muted-foreground hover:text-foreground">
            ‹ {back.label}
          </Link>
        )}
        <h1 className="text-xl font-semibold tracking-tight text-balance break-words">{title}</h1>
        {meta && <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>}
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="no-print flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({ title, description, action, children, className, bodyClassName, id }: { title?: ReactNode; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; id?: string }) {
  return (
    <section id={id} className={cn("min-w-0 rounded-xl border bg-surface", className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={cn("p-4 sm:p-5", (title || action) && "pt-3 sm:pt-3", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tone?: "default" | "warning" | "danger" | "success" }) {
  const body = (
    <>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("tnum mt-1 text-lg leading-tight font-semibold break-words sm:text-xl", tone === "warning" && "text-warning", tone === "danger" && "text-danger", tone === "success" && "text-success")}>{value}</span>
      {hint && <span className="mt-1 text-xs text-faint">{hint}</span>}
    </>
  );
  const style = "flex min-w-0 flex-col rounded-xl border bg-surface px-4 py-3.5";
  return href ? (
    <Link href={href} className={cn(style, "transition-colors hover:border-input hover:bg-elevated")}>
      {body}
    </Link>
  ) : (
    <div className={style}>{body}</div>
  );
}

export function Money({ value, className, signed }: { value: Paise | null | undefined; className?: string; signed?: boolean }) {
  return <span className={cn("tnum whitespace-nowrap", signed && value !== null && value !== undefined && value < 0n && "text-danger", className)}>{formatMoney(value)}</span>;
}

export function EmptyState({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      {Icon && <Icon className="mb-3 size-6 text-faint" aria-hidden />}
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="mt-1 max-w-md text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Details({ items, columns = 2 }: { items: { label: string; value: ReactNode; full?: boolean }[]; columns?: 1 | 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-4", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-2 xl:grid-cols-3")}>
      {items.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.full && "sm:col-span-full")}>
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="mt-0.5 text-sm break-words whitespace-pre-line">{item.value === null || item.value === undefined || item.value === "" ? <span className="text-faint">Not set</span> : item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Notice({ tone = "info", title, children, action, className }: { tone?: "info" | "warning" | "danger"; title?: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  const Icon = tone === "info" ? Info : tone === "warning" ? TriangleAlert : CircleAlert;
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={cn("flex gap-3 rounded-lg border p-3 text-sm", tone === "info" && "border-input bg-elevated", tone === "warning" && "border-warning/30 bg-warning-soft", tone === "danger" && "border-danger/30 bg-danger-soft", className)}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone === "info" && "text-info", tone === "warning" && "text-warning", tone === "danger" && "text-danger")} aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn("text-muted-foreground", title && "mt-0.5")}>{children}</div>}
        {action && <div className="mt-2 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}

export function LinkButton({ href, children, external, ...props }: Omit<ComponentProps<typeof Button>, "asChild"> & { href: string; external?: boolean }) {
  return (
    <Button asChild {...props}>
      {external ? (
        <a href={href} target="_blank" rel="noreferrer">
          {children}
        </a>
      ) : (
        <Link href={href}>{children}</Link>
      )}
    </Button>
  );
}

export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={cn("underline decoration-input underline-offset-4 hover:decoration-gold", className)} {...props} />;
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-2">
      <div role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? "Progress"} className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-elevated">
        <div className="h-full rounded-full bg-gold" style={{ width: `${clamped}%` }} />
      </div>
      <span className="tnum w-9 text-right text-xs text-muted-foreground">{clamped}%</span>
    </div>
  );
}

export function LinkTabs({ items, active, label }: { items: { key: string; label: string; href: string; count?: number }[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="no-print -mx-4 mb-5 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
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
