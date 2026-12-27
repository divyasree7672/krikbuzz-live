"use client";

import { CalendarDays, Radio, Trophy } from "lucide-react";

import { MatchCardGrid } from "@/components/match-card";
import { EmptyState, ErrorState, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { useMatches, useMatchState, useMatchStream } from "@/hooks/useMatchStream";
import { mergeScoreboard } from "@/lib/scoreboard";
import { FeaturedScoreboard } from "@/components/scoreboard";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

export default function MatchesPage() {
  const { data, isLoading, error, refetch } = useMatches();
  const stream = useMatchStream(DEMO_MATCH_ID);
  const featured = useMatchState(data?.featured?.id ?? DEMO_MATCH_ID, stream.lastSeq);
  const merged = mergeScoreboard(featured.data, stream);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-black tracking-tight text-slate-50 sm:text-3xl">Matches</h1>
        <p className="mt-1 text-sm text-slate-400">
          Live, upcoming and recently completed fixtures from the Krikbuzz Super Series.
        </p>
      </header>

      {error ? <ErrorState message={(error as Error).message} onRetry={() => void refetch()} /> : null}

      <section>
        <SectionTitle icon={<Radio className="h-4 w-4" aria-hidden />} title="Live now" subtitle="Streaming ball-by-ball over /ws" />
        {isLoading ? (
          <Skeleton className="h-28" />
        ) : data && data.live.length > 0 ? (
          <MatchCardGrid matches={data.live} variant="live" />
        ) : (
          <EmptyState title="No live matches" description="The demo match starts automatically with the server." />
        )}
      </section>

      {featured.data ? (
        <section>
          <SectionTitle
            icon={<Radio className="h-4 w-4" aria-hidden />}
            title="Featured scoreboard"
            subtitle={featured.isFetching ? "Streaming…" : undefined}
          />
          <FeaturedScoreboard state={featured.data} balls={merged.lastBalls} />
        </section>
      ) : null}

      <section>
        <SectionTitle icon={<CalendarDays className="h-4 w-4" aria-hidden />} title="Upcoming" />
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        ) : data && data.upcoming.length > 0 ? (
          <MatchCardGrid matches={data.upcoming} variant="upcoming" />
        ) : (
          <EmptyState title="Nothing scheduled" />
        )}
      </section>

      <section>
        <SectionTitle icon={<Trophy className="h-4 w-4" aria-hidden />} title="Recent results" />
        {isLoading ? (
          <Panel className="p-4">
            <Skeleton className="h-20" />
          </Panel>
        ) : data && data.recent.length > 0 ? (
          <MatchCardGrid matches={data.recent} variant="recent" />
        ) : (
          <EmptyState title="No completed matches" />
        )}
      </section>
    </div>
  );
}
