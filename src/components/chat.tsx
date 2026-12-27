"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, MessageSquareText, Send, ShieldCheck } from "lucide-react";

import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useChat, useMatchStream } from "@/hooks/useMatchStream";
import { useToast } from "@/components/toast";
import { Avatar, Button, EmptyState, Panel, SectionTitle, Skeleton, cx } from "@/components/ui";
import { clockTime } from "@/lib/cricket/format";
import type { ChatMessageDTO } from "@/lib/types";

export function ChatPanel({ matchId, height = "h-[440px]" }: { matchId: string; height?: string }) {
  const { user } = useAuth();
  const { push } = useToast();
  const stream = useMatchStream(matchId);
  const history = useChat(matchId);
  const [text, setText] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "error" | "info" | "success"; text: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const messages = useMemo<ChatMessageDTO[]>(() => {
    const map = new Map<string, ChatMessageDTO>();
    for (const message of history.data?.messages ?? []) map.set(message.id, message);
    for (const message of stream.messages) if (!map.has(message.id)) map.set(message.id, message);
    return [...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-120);
  }, [history.data, stream.messages]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const send = useMutation({
    mutationFn: async () => api.sendChat(matchId, text.trim()),
    onSuccess: (result) => {
      setText("");
      setFeedback({
        tone: "success",
        text: `Message sent • moderation: ${result.moderation.source === "ai" ? "AI approved" : "approved"}`,
      });
      void history.refetch();
    },
    onError: (error) => {
      const status = error instanceof ApiError ? error.status : 0;
      const message = error instanceof Error ? error.message : "Could not send message";
      setFeedback({ tone: status === 422 ? "error" : "info", text: message });
      push({ tone: "error", title: status === 422 ? "Message blocked" : "Message not sent", description: message });
      if (status === 422) setText("");
    },
  });

  return (
    <Panel className="flex flex-col p-4">
      <SectionTitle
        icon={<MessageSquareText className="h-4 w-4" aria-hidden />}
        title="Fan chat"
        subtitle="Live over the realtime stream • AI moderated • 5 messages per 10 seconds"
        action={
          <span className="inline-flex items-center gap-1 rounded-full border border-pitch-500/30 bg-pitch-500/10 px-2 py-1 text-[10px] font-semibold text-pitch-300">
            <ShieldCheck className="h-3 w-3" aria-hidden /> Safe chat
          </span>
        }
      />

      <div ref={scrollRef} className={cx("scroll-slim flex-1 space-y-3 overflow-y-auto rounded-xl border border-slate-500/12 bg-navy-950/50 p-3", height)}>
        {history.isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((key) => (
              <div key={key} className="flex gap-2">
                <Skeleton className="h-8 w-8 rounded-full" />
                <Skeleton className="h-12 flex-1" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<MessageSquareText className="h-6 w-6" aria-hidden />}
            title="No messages yet"
            description="Be the first to react to this delivery. Keep it cricket-friendly — moderation is on."
          />
        ) : (
          messages.map((message) => {
            const mine = message.username === user?.username;
            return (
              <article key={message.id} className={cx("flex gap-2.5 animate-[slide-up_0.25s_ease]", mine && "flex-row-reverse")}>
                <Avatar name={message.username} color={message.avatarColor} size={30} />
                <div
                  className={cx(
                    "max-w-[78%] rounded-xl border px-3 py-2",
                    mine ? "border-pitch-500/35 bg-pitch-500/10" : "border-slate-500/15 bg-navy-900/70",
                  )}
                >
                  <p className="flex items-baseline gap-2 text-[11px]">
                    <span className={cx("font-bold", mine ? "text-pitch-300" : "text-slate-200")}>{message.username}</span>
                    <span className="tabular text-[10px] text-slate-500">{clockTime(message.createdAt)}</span>
                  </p>
                  <p className="mt-0.5 break-words text-sm text-slate-100">{message.text}</p>
                </div>
              </article>
            );
          })
        )}
      </div>

      {feedback ? (
        <p
          className={cx(
            "mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px]",
            feedback.tone === "error"
              ? "border-red-500/35 bg-red-950/50 text-red-200"
              : feedback.tone === "success"
                ? "border-pitch-500/30 bg-pitch-500/10 text-pitch-200"
                : "border-amber-400/30 bg-amber-400/10 text-amber-200",
          )}
          role="status"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {feedback.text}
        </p>
      ) : null}

      {user ? (
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim().length > 0) send.mutate();
          }}
        >
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={280}
            placeholder="Say something about this ball…"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-xl border border-slate-500/25 bg-navy-950/70 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-pitch-500/60 focus:outline-none"
          />
          <Button type="submit" loading={send.isPending} disabled={text.trim().length === 0}>
            <Send className="h-4 w-4" aria-hidden /> Send
          </Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-500/15 bg-navy-900/60 p-3">
          <p className="flex-1 text-xs text-slate-300">Log in to join the conversation — chat is moderated and rate limited.</p>
          <Link href="/login">
            <Button size="sm" variant="outline">
              Log in
            </Button>
          </Link>
          <Link href="/signup">
            <Button size="sm">Sign up</Button>
          </Link>
        </div>
      )}
    </Panel>
  );
}
