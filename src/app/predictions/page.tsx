"use client";

import Link from "next/link";
import { Gauge, Info, Radio, Target, Trophy } from "lucide-react";

import { CommentaryFeed } from "@/components/commentary";
import { LeaderboardTable, PredictionPanel } from "@/components/predictions";
import { FeaturedScoreboard } from "@/components/scoreboard";
import { Button, Panel, ScoreboardSkeleton, SectionTitle, StatTile } from "@/components/ui";
import { useLeaderboard, useMatchState, useMatchStream } from "@/hooks/useMatchStream";
import { mergeScoreboard } from "@/lib/scoreboard";
import { useAuth } from "@/lib/auth-context";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

export default function PredictionsPage() {
  const stream = useMatchStream(DEMO_MATCH_ID);
  const { data: state, isLoading } = useMatchState(DEMO_MATCH_ID, stream.lastSeq);
  const merged = mergeScoreboard(state, stream);
  const { data: leaderboard, isLoading: boardLoading } = useLeaderboard(DEMO_MATCH_ID);
  const { user } = useAuth();

  const overResults = stream.events
    .filter((event) => event.type === "over-end")
    .slice(-6)
    .reverse();

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black tracking-tight text-slate-50 sm:text-3xl">Predictions</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Call the total runs in the next over before it starts. Predictions lock the moment the first ball is bowled —
            the server rejects anything late.
          </p>
        </div>
        <Link href="/leaderboard">
          <Button variant="outline" size="sm">
            <Trophy className="h-4 w-4" aria-hidden /> Full leaderboard
          </Button>
        </Link>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {isLoading || !state ? <ScoreboardSkeleton /> : <FeaturedScoreboard state={state} balls={merged.lastBalls} />}
          <PredictionPanel matchId={DEMO_MATCH_ID} state={state} />

          <Panel className="p-4">
            <SectionTitle icon={<Gauge className="h-4 w-4" aria-hidden />} title="Recently scored overs" subtitle="Points settle automatically when an over completes" />
            {overResults.length === 0 ? (
              <p className="text-xs text-slate-500">
                No over has completed since you opened this page. Overs settle every ~18 seconds as the simulator bowls.
              </p>
            ) : (
              <ul className="space-y-2">
                {overResults.map((event) =>
                  event.type === "over-end" ? (
                    <li key={`${event.innings}-${event.over}-${event.runs}`} className="rounded-lg border border-slate-500/12 bg-navy-900/60 p-3 text-xs">
                      <p className="font-semibold text-slate-100">
                        Innings {event.innings} • Over {event.over} • <span className="text-pitch-300">{event.runs} runs</span>
                      </p>
                      <p className="mt-1 flex flex-wrap gap-2 text-slate-400">
                        {event.results.length === 0 ? "No predictions were placed for this over." : null}
                        {event.results.map((result) => (
                          <span
                            key={result.id}
                            className="rounded-md border border-slate-500/15 bg-navy-800/70 px-2 py-1"
                          >
                            {result.username}: {result.bucket} → {result.actualBucket} •{" "}
                            <span className={result.points === 10 ? "text-pitch-300" : result.points > 0 ? "text-sky-300" : "text-red-300"}>
                              +{result.points}
                            </span>
                          </span>
                        ))}
                      </p>
                    </li>
                  ) : null,
                )}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel className="p-4">
            <SectionTitle icon={<Target className="h-4 w-4" aria-hidden />} title="Scoring" />
            <div className="grid grid-cols-3 gap-2">
              <StatTile label="Exact" value="10" hint="points" accent />
              <StatTile label="Adjacent" value="3" hint="points" />
              <StatTile label="Wrong" value="0" hint="points" />
            </div>
            <ul className="mt-3 space-y-2 text-[11px] text-slate-400">
              <li className="flex gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pitch-400" aria-hidden /> Buckets: 0-5, 6-10, 11+ runs (extras included).
              </li>
              <li className="flex gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pitch-400" aria-hidden /> One prediction per fan per over — UNIQUE(matchId, userId, innings, over).
              </li>
              <li className="flex gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pitch-400" aria-hidden /> Late predictions get HTTP 409 with “over already started”.
              </li>
            </ul>
          </Panel>

          <Panel className="p-4">
            <SectionTitle icon={<Trophy className="h-4 w-4" aria-hidden />} title="Leaderboard" subtitle={user ? `Your rank: ${leaderboard?.you?.rank ?? "unranked"}` : undefined} />
            <LeaderboardTable rows={(leaderboard?.leaderboard ?? []).slice(0, 8)} loading={boardLoading} currentUserId={user?.id} />
          </Panel>

          <Panel className="p-4">
            <SectionTitle icon={<Radio className="h-4 w-4" aria-hidden />} title="Ball feed" />
            <CommentaryFeed balls={merged.commentary.length ? merged.commentary : merged.lastBalls} maxHeight="max-h-[320px]" />
          </Panel>
        </div>
      </div>
    </div>
  );
}
