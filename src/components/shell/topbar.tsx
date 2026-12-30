"use client";

import { Bell, BookOpenText, Building2, CheckSquare, FolderKanban, Inbox, LogOut, Plus, ReceiptText, Search, Settings, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { logout } from "@/actions/auth";
import { markNotificationsRead } from "@/actions/settings";
import type { SearchHit } from "@/app/api/search/route";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/text";
import { PAGES } from "./nav";

const QUICK = [
  { href: "/enquiries/new", label: "New enquiry", icon: Inbox },
  { href: "/projects/new", label: "New project", icon: FolderKanban },
  { href: "/finance/payments/new", label: "Record payment", icon: Wallet },
  { href: "/expenses/new", label: "Add expense", icon: ReceiptText },
  { href: "/tasks/new", label: "New task", icon: CheckSquare },
  { href: "/abstracts/upload", label: "Upload abstract", icon: BookOpenText },
  { href: "/colleges/new", label: "New college", icon: Building2 },
];

export function QuickAdd() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm">
          <Plus aria-hidden />
          <span className="hidden sm:inline">Add</span>
          <span className="sr-only sm:hidden">Add a record</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {QUICK.map((item) => (
          <DropdownMenuItem key={item.href} asChild>
            <Link href={item.href}>
              <item.icon aria-hidden /> {item.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setState("loading");
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(text)}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        setHits((await response.json()) as SearchHit[]);
        setState("idle");
      } catch {
        if (!controller.signal.aborted) setState("failed");
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const text = query.trim();
  const pages = PAGES.filter((item) => !text || item.label.toLowerCase().includes(text.toLowerCase()));
  const shown = text.length < 2 ? [] : hits;
  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex h-9 w-full max-w-sm items-center gap-2 rounded-md border border-input bg-elevated/60 px-3 text-sm text-muted-foreground hover:text-foreground">
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="truncate">Search</span>
        <kbd className="ml-auto hidden text-xs text-faint sm:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="top-[12%] translate-y-0 overflow-hidden p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">Search</DialogTitle>
          <DialogDescription className="sr-only">Find projects, people, tasks and pages</DialogDescription>
          <Command shouldFilter={false}>
            <CommandInput value={query} onValueChange={setQuery} placeholder="Name, phone number or code such as P-0012" />
            <CommandList className="max-h-96">
              <CommandEmpty>{state === "loading" ? "Searching…" : state === "failed" ? "Search is not available. Check the connection." : "Nothing matches."}</CommandEmpty>
              {[...new Set(shown.map((hit) => hit.group))].map((group) => (
                <CommandGroup key={group} heading={group}>
                  {shown
                    .filter((hit) => hit.group === group)
                    .map((hit) => (
                      <CommandItem key={hit.href} value={hit.href} onSelect={() => go(hit.href)}>
                        <span className="truncate">{hit.title}</span>
                        <span className="ml-auto truncate pl-4 text-xs text-faint">{hit.hint}</span>
                      </CommandItem>
                    ))}
                </CommandGroup>
              ))}
              {pages.length > 0 && (
                <CommandGroup heading="Go to">
                  {pages.map((item) => (
                    <CommandItem key={item.label} value={`page:${item.label}`} onSelect={() => go(item.href)}>
                      <item.icon aria-hidden /> {item.label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}

export interface BellItem {
  id: string;
  title: string;
  body: string | null;
  href: string | null;
  when: string;
  unread: boolean;
}

export function NotificationBell({ unread, items }: { unread: number; items: BellItem[] }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative">
          <Bell aria-hidden />
          {unread > 0 && <span className="tnum absolute top-0.5 right-0.5 min-w-4 rounded-full bg-gold px-1 text-[10px] leading-4 font-semibold text-primary-foreground">{unread > 99 ? "99+" : unread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <p className="text-sm font-medium">Notifications</p>
          {unread > 0 && (
            <button type="button" disabled={pending} onClick={() => startTransition(async () => void (await markNotificationsRead({})))} className="text-xs text-muted-foreground hover:text-foreground">
              Mark all as read
            </button>
          )}
        </div>
        {items.length ? (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href ?? "/notifications"}
                  onClick={() => {
                    setOpen(false);
                    if (item.unread) startTransition(async () => void (await markNotificationsRead({ id: item.id })));
                  }}
                  className="flex gap-3 px-4 py-3 hover:bg-hover"
                >
                  <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", item.unread ? "bg-gold" : "bg-transparent")} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm break-words">
                      {item.unread && <span className="sr-only">Unread: </span>}
                      {item.title}
                    </span>
                    {item.body && <span className="block text-xs break-words text-muted-foreground">{item.body}</span>}
                    <span className="block text-xs text-faint">{item.when}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing yet. Payments, deadlines and new enquiries show up here.</p>
        )}
        <Link href="/notifications" onClick={() => setOpen(false)} className="block border-t px-4 py-2.5 text-center text-xs text-muted-foreground hover:text-foreground">
          See all
        </Link>
      </PopoverContent>
    </Popover>
  );
}

export function UserMenu({ name, email, role }: { name: string; email: string; role: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Account menu for ${name}`} className="flex size-8 items-center justify-center rounded-full border border-input bg-elevated text-xs font-medium">
        {initials(name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <span className="block truncate">{name}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">{email}</span>
          <span className="block text-xs font-normal text-faint">{role}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings aria-hidden /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void logout()}>
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
