"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { AuthProvider, useAuth } from "@/lib/auth-context";
import { ToastProvider, useToast } from "@/components/toast";
import { useMatchStream } from "@/hooks/useMatchStream";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 3000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
}

/** Global wicket push notifications + toast for every ball event. */
function LiveEventBridge() {
  const stream = useMatchStream(DEMO_MATCH_ID);
  const { push } = useToast();
  const { user } = useAuth();
  const seenSeqs = useRef<Set<number>>(new Set());
  const seenEvents = useRef<Set<string>>(new Set());
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");

  useEffect(() => {
    if (typeof window === "undefined" || typeof Notification === "undefined") {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission);
  }, []);

  useEffect(() => {
    const wickets = stream.events.filter((event) => event.type === "wicket");
    for (const event of wickets) {
      if (event.type !== "wicket") continue;
      const key = `${event.matchId}:${event.seq}`;
      if (seenEvents.current.has(key)) continue;
      seenEvents.current.add(key);
      push({ tone: "wicket", title: "WICKET! 🏏", description: event.message });
      if (typeof window !== "undefined" && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification("Krikbuzz Live — Wicket!", { body: event.message, tag: key });
        } catch {
          /* some browsers block non-service-worker notifications; the toast covers it */
        }
      }
    }
    const summaries = stream.events.filter((event) => event.type === "innings-summary");
    for (const event of summaries) {
      if (event.type !== "innings-summary") continue;
      const key = `summary:${event.innings}:${event.summary.slice(0, 24)}`;
      if (seenEvents.current.has(key)) continue;
      seenEvents.current.add(key);
      push({ tone: "info", title: `Innings ${event.innings} summary`, description: event.summary });
    }
    const overEnds = stream.events.filter((event) => event.type === "over-end");
    for (const event of overEnds) {
      if (event.type !== "over-end") continue;
      const mine = event.results.find((result) => result.username === user?.username);
      if (!mine) continue;
      const key = `pred:${event.innings}:${event.over}:${user?.username ?? ""}`;
      if (seenEvents.current.has(key)) continue;
      seenEvents.current.add(key);
      push({
        tone: mine.points >= 10 ? "success" : mine.points > 0 ? "info" : "error",
        title: `Over ${event.over} scored ${event.runs} runs`,
        description:
          mine.points === 10
            ? `Bang on! You predicted ${mine.bucket} — +10 points`
            : mine.points === 3
              ? `Close! Actual bucket was ${mine.actualBucket} — +3 points`
              : `Missed. Actual bucket was ${mine.actualBucket} — 0 points`,
      });
    }
  }, [stream.events, push, user?.username]);

  useEffect(() => {
    // keep a bounded memory footprint for very long sessions
    if (seenSeqs.current.size > 500) seenSeqs.current.clear();
  }, [stream.lastSeq]);

  return null;
}

export function NotificationBellSlot() {
  return null;
}

export function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return Promise.resolve("unsupported");
  return Notification.requestPermission();
}

function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* PWA is a progressive enhancement — never block the app */
    });
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ToastProvider>
          <LiveEventBridge />
          <ServiceWorkerRegistrar />
          {children}
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
