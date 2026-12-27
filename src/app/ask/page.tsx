"use client";

import { AskPanel } from "@/components/ask";
import { CommentaryFeed } from "@/components/commentary";
import { FeaturedScoreboard } from "@/components/scoreboard";
import { ScoreboardSkeleton } from "@/components/ui";
import { useMatchState, useMatchStream } from "@/hooks/useMatchStream";
import { mergeScoreboard } from "@/lib/scoreboard";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

export default function AskPage() {
  const stream = useMatchStream(DEMO_MATCH_ID);
  const { data: state, isLoading } = useMatchState(DEMO_MATCH_ID, stream.lastSeq);
  const merged = mergeScoreboard(state, stream);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-black tracking-tight text-slate-50 sm:text-3xl">Ask the Match</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">
          An AI analyst that only knows what the database knows. Ask about the score, the top scorer, wickets, run rate,
          who is batting or bowling, the last over or the chase.
        </p>
      </header>

      <AskPanel matchId={DEMO_MATCH_ID} />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {isLoading || !state ? <ScoreboardSkeleton /> : <FeaturedScoreboard state={state} balls={merged.lastBalls} compact />}
        </div>
        <CommentaryFeed balls={merged.commentary.length ? merged.commentary : merged.lastBalls} maxHeight="max-h-[420px]" />
      </div>
    </div>
  );
}
