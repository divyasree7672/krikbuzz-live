"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquareText, Pause, Play, Sparkles } from "lucide-react";

import { EmptyState, Panel, SectionTitle, Skeleton, cx } from "@/components/ui";
import { ballChip, timeAgo } from "@/lib/cricket/format";
import type { BallDTO } from "@/lib/types";

function CommentaryRow({ ball }: { ball: BallDTO }) {
  const chip = ballChip(ball);
  const isAi = ball.commentarySource === "ai";
  return (
    <li className="flex gap-3 border-b border-slate-500/8 pb-3 last:border-0 last:pb-0 animate-[slide-up_0.3s_ease]">
      <div className="flex w-14 shrink-0 flex-col items-center gap-1">
        <span
          className={cx(
            "tabular inline-flex h-7 w-9 items-center justify-center rounded-md border text-[11px] font-bold",
            chip.tone === "wicket"
              ? "border-red-500/50 bg-red-500/15 text-red-200"
              : chip.tone === "six"
                ? "border-pitch-400/60 bg-pitch-500/20 text-pitch-200"
                : chip.tone === "four"
                  ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                  : chip.tone === "extra"
                    ? "border-amber-400/40 bg-amber-400/12 text-amber-200"
                    : "border-slate-500/25 bg-navy-900/80 text-slate-300",
          )}
        >
          {chip.label}
        </span>
        <span className="tabular text-[10px] text-slate-500">{ball.over}.{ball.ball}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed text-slate-200">
          {ball.commentary || <span className="text-slate-500">Generating commentary…</span>}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
          <span>
            {ball.bowler} → {ball.batter}
          </span>
          <span aria-hidden>•</span>
          <span className="tabular">seq #{ball.seq}</span>
          <span aria-hidden>•</span>
          <span>{timeAgo(ball.timestamp)}</span>
          {isAi ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-pitch-500/35 bg-pitch-500/10 px-1.5 py-0.5 font-semibold text-pitch-300">
              <Sparkles className="h-2.5 w-2.5" aria-hidden /> AI
            </span>
          ) : null}
        </p>
      </div>
    </li>
  );
}

export function CommentaryFeed({
  balls,
  loading = false,
  maxHeight = "max-h-[520px]",
}: {
  balls: BallDTO[];
  loading?: boolean;
  maxHeight?: string;
}) {
  const [autoScroll, setAutoScroll] = useState(true);
  const listRef = useRef<HTMLOListElement | null>(null);
  const items = [...balls].reverse();

  useEffect(() => {
    if (!autoScroll || !listRef.current) return;
    listRef.current.scrollTo({ top: 0, behavior: "smooth" });
  }, [balls.length, autoScroll]);

  return (
    <Panel className="p-4">
      <SectionTitle
        icon={<MessageSquareText className="h-4 w-4" aria-hidden />}
        title="Live commentary"
        subtitle="AI-written, grounded in the actual delivery data"
        action={
          <button
            type="button"
            onClick={() => setAutoScroll((value) => !value)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-pitch-500/50 hover:text-pitch-300"
            aria-pressed={autoScroll}
          >
            {autoScroll ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
            {autoScroll ? "Auto-scroll on" : "Auto-scroll off"}
          </button>
        }
      />
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((key) => (
            <div key={key} className="flex gap-3">
              <Skeleton className="h-7 w-9" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState title="No commentary yet" description="The simulator delivers a ball every 3 seconds — the feed will fill up momentarily." />
      ) : (
        <ol ref={listRef} className={cx("scroll-slim space-y-3 overflow-y-auto pr-1", maxHeight)}>
          {items.map((ball) => (
            <CommentaryRow key={ball.seq} ball={ball} />
          ))}
        </ol>
      )}
    </Panel>
  );
}
