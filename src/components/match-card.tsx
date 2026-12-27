"use client";

import Link from "next/link";
import { CalendarClock, ChevronRight, MapPin, Trophy } from "lucide-react";

import { LiveBadge, Panel, cx } from "@/components/ui";
import { countdown, timeAgo } from "@/lib/cricket/format";
import type { MatchSummaryDTO } from "@/lib/types";

export function MatchCard({ match, variant }: { match: MatchSummaryDTO; variant: "upcoming" | "recent" | "live" }) {
  const href = `/matches/${match.id}`;
  return (
    <Panel hover className="p-4">
      <Link href={href} className="group block focus:outline-none">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              {match.series} • {match.format}
            </p>
            <h3 className="font-display mt-1 truncate text-sm font-bold text-slate-50 group-hover:text-pitch-300">
              {match.title}
            </h3>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
              <MapPin className="h-3 w-3" aria-hidden /> {match.venue}, {match.city}
            </p>
          </div>
          {variant === "live" ? (
            <LiveBadge />
          ) : variant === "upcoming" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/10 px-2 py-1 text-[10px] font-semibold text-sky-200">
              <CalendarClock className="h-3 w-3" aria-hidden /> {countdown(match.startsAt)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-500/30 bg-navy-900/70 px-2 py-1 text-[10px] font-semibold text-slate-300">
              <Trophy className="h-3 w-3 text-gold-400" aria-hidden /> {timeAgo(match.startsAt)}
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-500/10 pt-3">
          <p className={cx("min-w-0 flex-1 text-xs", variant === "recent" ? "text-slate-300" : "text-slate-400")}>
            {variant === "upcoming"
              ? `${match.teamAShort} vs ${match.teamBShort} • ${new Date(match.startsAt).toLocaleString([], {
                  weekday: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}`
              : match.result ?? `${match.teamAShort} vs ${match.teamBShort}`}
          </p>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-pitch-400" aria-hidden />
        </div>
      </Link>
    </Panel>
  );
}

export function MatchCardGrid({ matches, variant }: { matches: MatchSummaryDTO[]; variant: "upcoming" | "recent" | "live" }) {
  if (matches.length === 0) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {matches.map((match) => (
        <MatchCard key={match.id} match={match} variant={variant} />
      ))}
    </div>
  );
}
