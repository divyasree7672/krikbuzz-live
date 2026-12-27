"use client";

import { MessagesSquare, ShieldCheck } from "lucide-react";

import { ChatPanel } from "@/components/chat";
import { CommentaryFeed } from "@/components/commentary";
import { LastSixBalls } from "@/components/scoreboard";
import { LiveBadge, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { useMatchState, useMatchStream } from "@/hooks/useMatchStream";
import { mergeScoreboard } from "@/lib/scoreboard";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

export default function ChatPage() {
  const stream = useMatchStream(DEMO_MATCH_ID);
  const { data: state, isLoading } = useMatchState(DEMO_MATCH_ID, stream.lastSeq);
  const merged = mergeScoreboard(state, stream);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-black tracking-tight text-slate-50 sm:text-3xl">Fan Chat</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Match-specific chat streamed in real time. Every message is moderated by AI before it is stored, and each fan
          may send at most 5 messages per 10 seconds.
        </p>
      </header>

      <Panel className="p-4">
        <SectionTitle
          icon={<MessagesSquare className="h-4 w-4" aria-hidden />}
          title={state ? state.match.title : "Live match"}
          subtitle={state ? `${state.battingTeam} ${state.score.runs}/${state.score.wickets} (${state.score.overs})` : undefined}
          action={state?.live ? <LiveBadge /> : null}
        />
        {isLoading || !state ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            <LastSixBalls balls={merged.lastBalls} />
            <span className="text-xs text-slate-400">
              CRR {state.score.runRate} • {state.bowler ? `${state.bowler.name} ${state.bowler.wickets}/${state.bowler.runs}` : "bowler TBD"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-pitch-500/30 bg-pitch-500/10 px-2.5 py-1 text-[10px] font-semibold text-pitch-300">
              <ShieldCheck className="h-3 w-3" aria-hidden /> AI moderation on
            </span>
          </div>
        )}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChatPanel matchId={DEMO_MATCH_ID} height="h-[520px]" />
        </div>
        <CommentaryFeed balls={merged.commentary.length ? merged.commentary : merged.lastBalls} maxHeight="max-h-[520px]" />
      </div>
    </div>
  );
}
