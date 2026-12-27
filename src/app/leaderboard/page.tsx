"use client";

import { Crown, Medal, TrendingUp, Users } from "lucide-react";

import { LeaderboardTable } from "@/components/predictions";
import { Button, Panel, SectionTitle, StatTile } from "@/components/ui";
import { useLeaderboard } from "@/hooks/useMatchStream";
import { useAuth } from "@/lib/auth-context";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";
import Link from "next/link";

export default function LeaderboardPage() {
  const { data, isLoading, refetch } = useLeaderboard(DEMO_MATCH_ID);
  const { user } = useAuth();

  const top = data?.leaderboard[0];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-black tracking-tight text-slate-50 sm:text-3xl">Leaderboard</h1>
        <p className="mt-1 text-sm text-slate-400">
          Every prediction is scored the moment its over ends. Points, accuracy and rank update live.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Fans ranked" value={data?.totalFans ?? 0} accent />
        <StatTile label="Top scorer" value={top ? top.username : "—"} hint={top ? `${top.totalPoints} points` : "no predictions yet"} />
        <StatTile
          label="Your points"
          value={data?.you?.totalPoints ?? 0}
          hint={data?.you ? `rank ${data.you.rank ?? "—"} • ${data.you.accuracy}% accuracy` : "log in to play"}
        />
        <StatTile label="Your correct calls" value={data?.you ? `${data.you.correctPredictions}/${data.you.totalPredictions}` : "—"} />
      </div>

      {data?.you ? (
        <Panel className="flex flex-wrap items-center gap-3 border-pitch-500/30 bg-pitch-500/8 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-pitch-500/20 text-pitch-300">
            <Crown className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-50">
              {data.you.username} • rank #{data.you.rank ?? "—"}
            </p>
            <p className="text-xs text-slate-400">
              {data.you.totalPoints} points from {data.you.totalPredictions} scored predictions ({data.you.accuracy}% exact).
            </p>
          </div>
          <Link href="/predictions">
            <Button size="sm">
              <TrendingUp className="h-4 w-4" aria-hidden /> Predict now
            </Button>
          </Link>
        </Panel>
      ) : (
        <Panel className="flex flex-wrap items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-500/15 text-sky-300">
            <Users className="h-5 w-5" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 text-xs text-slate-300">
            Log in to place predictions and see your own rank on this board.
          </p>
          <Link href="/login">
            <Button size="sm" variant="outline">
              Log in
            </Button>
          </Link>
          <Link href="/signup">
            <Button size="sm">Sign up</Button>
          </Link>
        </Panel>
      )}

      <Panel className="p-4">
        <SectionTitle
          icon={<Medal className="h-4 w-4" aria-hidden />}
          title="All-time prediction table"
          subtitle="Sorted by points, then exact calls, then username"
          action={
            <Button size="sm" variant="ghost" onClick={() => void refetch()}>
              Refresh
            </Button>
          }
        />
        <LeaderboardTable rows={data?.leaderboard ?? []} loading={isLoading} currentUserId={user?.id} />
      </Panel>
    </div>
  );
}
