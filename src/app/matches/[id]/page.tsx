"use client";

import Link from "next/link";
import { use } from "react";
import { ArrowLeft, CalendarClock, MapPin, Trophy } from "lucide-react";

import { CommentaryFeed } from "@/components/commentary";
import { ChatPanel } from "@/components/chat";
import { PredictionPanel } from "@/components/predictions";
import { FeaturedScoreboard, InningsSummaryCard } from "@/components/scoreboard";
import { Button, EmptyState, ErrorState, Panel, ScoreboardSkeleton, SectionTitle } from "@/components/ui";
import { useMatchState, useMatchStream } from "@/hooks/useMatchStream";
import { mergeScoreboard } from "@/lib/scoreboard";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

export default function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const matchId = id === DEMO_MATCH_ID || id ? id : DEMO_MATCH_ID;
  const stream = useMatchStream(matchId);
  const { data: state, isLoading, error, refetch } = useMatchState(matchId, stream.lastSeq);
  const merged = mergeScoreboard(state, stream);
  const isLive = state?.live ?? false;

  return (
    <div className="space-y-5">
      <Link
        href="/matches"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-pitch-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> All matches
      </Link>

      {error ? <ErrorState message={`Match unavailable: ${(error as Error).message}`} onRetry={() => void refetch()} /> : null}

      {isLoading || !state ? (
        <ScoreboardSkeleton />
      ) : (
        <>
          <FeaturedScoreboard state={state} balls={merged.lastBalls} />

          {!isLive ? (
            <Panel className="p-4">
              <SectionTitle
                icon={state.match.status === "upcoming" ? <CalendarClock className="h-4 w-4" aria-hidden /> : <Trophy className="h-4 w-4" aria-hidden />}
                title={state.match.status === "upcoming" ? "Match not started" : "Match completed"}
              />
              <p className="flex items-center gap-1.5 text-sm text-slate-300">
                <MapPin className="h-4 w-4 text-slate-500" aria-hidden /> {state.match.venue}, {state.match.city}
              </p>
              {state.match.result ? <p className="mt-2 text-sm font-semibold text-pitch-300">{state.match.result}</p> : null}
              <p className="mt-2 text-xs text-slate-400">
                {state.match.status === "upcoming"
                  ? `Starts ${new Date(state.match.startsAt).toLocaleString()}. The live simulator runs continuously on the demo match.`
                  : "Full ball-by-ball data for completed fixtures is archived."}
              </p>
              <div className="mt-3">
                <Link href={`/matches/${DEMO_MATCH_ID}`}>
                  <Button size="sm" variant="outline">
                    Go to the live demo match
                  </Button>
                </Link>
              </div>
            </Panel>
          ) : (
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="space-y-5 lg:col-span-2">
                <CommentaryFeed balls={merged.commentary.length ? merged.commentary : merged.lastBalls} />
                <InningsSummaryCard state={state} />
              </div>
              <div className="space-y-5">
                <PredictionPanel matchId={matchId} state={state} />
                <ChatPanel matchId={matchId} height="h-[360px]" />
                <Panel className="p-4">
                  <SectionTitle icon={<Trophy className="h-4 w-4" aria-hidden />} title="Match tools" />
                  <div className="grid gap-2">
                    <Link href="/ask">
                      <Button variant="outline" size="sm" className="w-full">
                        Ask the Match (AI)
                      </Button>
                    </Link>
                    <Link href="/leaderboard">
                      <Button variant="outline" size="sm" className="w-full">
                        Prediction leaderboard
                      </Button>
                    </Link>
                  </div>
                </Panel>
              </div>
            </div>
          )}
        </>
      )}

      {!isLoading && !state && !error ? (
        <EmptyState title="Match not found" description={`No match exists with id "${matchId}".`} />
      ) : null}
    </div>
  );
}
