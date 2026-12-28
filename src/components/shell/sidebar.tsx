"use client";

import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { isActive, NAV } from "./nav";

function Links({ collapsed, badges, onNavigate }: { collapsed?: boolean; badges: { whatsapp: number }; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 pb-4">
      {NAV.map((group) => (
        <div key={group.label ?? "top"} className="mt-4 first:mt-0">
          {group.label && (collapsed ? <div className="mx-3 mb-2 border-t" /> : <p className="px-3 pb-1 text-xs text-faint">{group.label}</p>)}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(item.href, pathname);
              const count = item.badge ? badges[item.badge] : 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "relative flex h-9 items-center gap-3 rounded-md px-3 text-sm transition-colors",
                      active ? "bg-elevated font-medium text-foreground" : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground",
                      collapsed && "justify-center px-0",
                    )}
                  >
                    <item.icon className={cn("size-4 shrink-0", active && "text-gold")} aria-hidden />
                    <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
                    {count > 0 && (
                      <span className={cn("tnum ml-auto rounded bg-gold-soft px-1.5 text-xs text-gold", collapsed && "absolute top-0 right-0 ml-0")} title={`${count} WhatsApp ${count === 1 ? "chat" : "chats"} to review`}>
                        {count}
                        <span className="sr-only"> WhatsApp chats to review</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2.5 px-3", collapsed && "justify-center px-0")}>
      <Image src="/icon-512.png" alt={collapsed ? "Dashboard" : ""} width={24} height={24} />
      {!collapsed && <span className="truncate text-sm font-semibold">Zenith Business</span>}
    </Link>
  );
}

export function Sidebar({ initialCollapsed, badges }: { initialCollapsed: boolean; badges: { whatsapp: number } }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `zbm_sidebar=${next ? "closed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <aside className={cn("no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-surface/40 transition-[width] duration-200 lg:flex", collapsed ? "w-16" : "w-60")}>
      <div className="flex h-14 shrink-0 items-center">
        <Brand collapsed={collapsed} />
      </div>
      <Links collapsed={collapsed} badges={badges} />
      <div className={cn("border-t p-2", collapsed && "flex justify-center")}>
        <Button variant="ghost" size={collapsed ? "icon" : "sm"} onClick={toggle} aria-label={collapsed ? "Expand menu" : "Collapse menu"} className="text-muted-foreground">
          {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          {!collapsed && "Collapse"}
        </Button>
      </div>
    </aside>
  );
}

export function MobileMenu({ badges }: { badges: { whatsapp: number } }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className="-ml-2 lg:hidden">
          <Menu aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 gap-0 bg-surface p-0">
        <SheetHeader className="h-14 justify-center p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">All sections</SheetDescription>
          <Brand />
        </SheetHeader>
        <Links badges={badges} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
