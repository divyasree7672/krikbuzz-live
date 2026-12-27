"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Crown,
  Gauge,
  MessagesSquare,
  Radio,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from "lucide-react";

import { CommentaryFeed } from "@/components/commentary";
import { MatchCardGrid } from "@/components/match-card";
import { FeaturedScoreboard, InningsSummaryCard } from "@/components/scoreboard";
import { Button, EmptyState, ErrorState, Panel, ScoreboardSkeleton, SectionTitle, Skeleton, cx } from "@/components/ui";
import { useLeaderboard, useMatchState, useMatchStream, useMatches } from "@/hooks/useMatchStream";
import { mergeScoreboard } from "@/lib/scoreboard";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";
import { useAuth } from "@/lib/auth-context";
import { timeAgo } from "@/lib/cricket/format";

export default function HomePage() {
  const stream = useMatchStream(DEMO_MATCH_ID);
  const { data: state, isLoading, error, refetch, isFetching } = useMatchState(DEMO_MATCH_ID, stream.lastSeq);
  const merged = mergeScoreboard(state, stream);
  const { data: fixtures } = useMatches();
  const { data: leaderboard } = useLeaderboard(DEMO_MATCH_ID);
  const { user } = useAuth();

  const commentaryBalls = merged.commentary.length ? merged.commentary : [...merged.lastBalls].reverse();

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black tracking-tight text-slate-50 sm:text-3xl">
            Live from the <span className="text-pitch-400">Krikbuzz</span> Arena
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            A ball is bowled every 3 seconds, streamed to every fan in under a second, and written up by AI — all from
            PostgreSQL. Nothing here is a mock.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            <Radio className="h-4 w-4" aria-hidden /> Refresh
          </Button>
          <Link href="/predictions">
            <Button size="sm">
              <Target className="h-4 w-4" aria-hidden /> Predict next over
            </Button>
          </Link>
        </div>
      </section>

      {error ? <ErrorState message={`Could not load the live scoreboard: ${(error as Error).message}`} onRetry={() => void refetch()} /> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {isLoading || !state ? (
            <ScoreboardSkeleton />
          ) : (
            <FeaturedScoreboard state={state} balls={merged.lastBalls} />
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Link href="/predictions" className="group">
              <Panel hover className="h-full p-4">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-pitch-500/15 text-pitch-300">
                  <Target className="h-4.5 w-4.5" aria-hidden />
                </span>
                <h2 className="font-display mt-2.5 text-sm font-bold text-slate-50 group-hover:text-pitch-300">Predictions</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Call the next over: 0-5, 6-10 or 11+. Exact bucket earns 10 points, adjacent earns 3.
                </p>
              </Panel>
            </Link>
            <Link href="/ask" className="group">
              <Panel hover className="h-full p-4">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300">
                  <Sparkles className="h-4.5 w-4.5" aria-hidden />
                </span>
                <h2 className="font-display mt-2.5 text-sm font-bold text-slate-50 group-hover:text-sky-300">Ask the Match</h2>
                <p className="mt-1 text-xs text-slate-400">
                  “Who is the top scorer?” — answered only from verified database statistics.
                </p>
              </Panel>
            </Link>
            <Link href="/chat" className="group">
              <Panel hover className="h-full p-4">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
                  <MessagesSquare className="h-4.5 w-4.5" aria-hidden />
                </span>
                <h2 className="font-display mt-2.5 text-sm font-bold text-slate-50 group-hover:text-amber-300">Fan Chat</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Real-time match chat with AI moderation and a 5-per-10-second rate limit.
                </p>
              </Panel>
            </Link>
          </div>

          {state ? <InningsSummaryCard state={state} /> : null}
        </div>

        <div className="space-y-5">
          <Panel className="p-4">
            <SectionTitle
              icon={<Gauge className="h-4 w-4" aria-hidden />}
              title="Match pulse"
              subtitle={
                isFetching
                  ? "Updating…"
                  : merged.lastBalls.length
                    ? `Last ball ${timeAgo(merged.lastBalls[merged.lastBalls.length - 1].timestamp)}`
                    : undefined
              }
            />
            <dl className="grid grid-cols-2 gap-2 text-sm">
              {[
                { label: "Stream", value: stream.status === "live" ? "Live" : stream.status, tone: stream.status === "live" },
                { label: "Last seq", value: `#${stream.lastSeq}`, tone: false },
                { label: "Replayed", value: stream.replayedCount, tone: false },
                { label: "Balls cached", value: stream.balls.length, tone: false },
              ].map((item) => (
                <div
                  key={item.label}
                  className={cx(
                    "rounded-lg border px-3 py-2",
                    item.tone ? "border-pitch-500/40 bg-pitch-500/10" : "border-slate-500/15 bg-navy-900/60",
                  )}
                >
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{item.label}</dt>
                  <dd className={cx("tabular mt-0.5 text-sm font-bold capitalize", item.tone ? "text-pitch-300" : "text-slate-100")}>
                    {String(item.value)}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 rounded-lg border border-slate-500/12 bg-navy-950/50 p-3 text-[11px] leading-relaxed text-slate-400">
              <p className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Zap className="h-3.5 w-3.5 text-gold-400" aria-hidden /> Never miss a ball
              </p>
              <p className="mt-1">
                Your client remembers seq #{stream.lastSeq}. On reconnect the server replays everything newer from
                PostgreSQL before switching back to live — no gaps, no duplicates, no out-of-order balls.
              </p>
            </div>
            {!user ? (
              <div className="mt-3">
                <Link href="/signup" className="block">
                  <Button className="w-full" size="sm">
                    <Crown className="h-4 w-4" aria-hidden /> Join free to predict &amp; chat
                  </Button>
                </Link>
              </div>
            ) : null}
          </Panel>

          {leaderboard && leaderboard.leaderboard.length > 0 ? (
            <Panel className="p-4">
              <SectionTitle
                icon={<Trophy className="h-4 w-4" aria-hidden />}
                title="Top predictors"
                action={
                  <Link href="/leaderboard" className="text-[11px] font-semibold text-pitch-400 hover:text-pitch-300">
                    View all
                  </Link>
                }
              />
              <ol className="space-y-2">
                {leaderboard.leaderboard.slice(0, 3).map((row) => (
                  <li key={row.userId} className="flex items-center gap-3 rounded-lg border border-slate-500/12 bg-navy-900/60 px-3 py-2">
                    <span
                      className={cx(
                        "tabular grid h-6 w-6 place-items-center rounded-md text-[11px] font-bold",
                        row.rank === 1 ? "bg-gold-400/20 text-gold-400" : "bg-navy-800 text-slate-300",
                      )}
                    >
                      {row.rank}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-100">{row.username}</span>
                    <span className="tabular text-xs font-bold text-pitch-300">{row.totalPoints} pts</span>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}

          <CommentaryFeed balls={commentaryBalls} loading={isLoading} maxHeight="max-h-[420px]" />
        </div>
      </div>

      <section>
        <SectionTitle
          icon={<CalendarDays className="h-4 w-4" aria-hidden />}
          title="Upcoming matches"
          subtitle="Fixtures from the Krikbuzz Super Series"
          action={
            <Link href="/matches" className="inline-flex items-center gap-1 text-[11px] font-semibold text-pitch-400 hover:text-pitch-300">
              All matches <ArrowRight className="h-3 w-3" aria-hidden />
            </Link>
          }
        />
        {fixtures ? (
          fixtures.upcoming.length > 0 ? (
            <MatchCardGrid matches={fixtures.upcoming} variant="upcoming" />
          ) : (
            <EmptyState title="No upcoming fixtures" description="New fixtures appear here as soon as they are scheduled." />
          )
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-28" />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle icon={<Trophy className="h-4 w-4" aria-hidden />} title="Recent results" subtitle="Completed matches and final scores" />
        {fixtures ? (
          fixtures.recent.length > 0 ? (
            <MatchCardGrid matches={fixtures.recent} variant="recent" />
          ) : (
            <EmptyState title="No recent results yet" />
          )
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-28" />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
