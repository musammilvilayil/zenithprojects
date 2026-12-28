"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markRead } from "@/actions/whatsapp";

/** Picks up new messages while the inbox is open and visible, and clears the unread count of the open chat. */
export function InboxRefresh({ conversationId, unread }: { conversationId: string | null; unread: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && router.refresh(), 20_000);
    return () => clearInterval(timer);
  }, [router]);
  useEffect(() => {
    if (conversationId && unread) void markRead({ conversationId });
  }, [conversationId, unread]);
  return null;
}
