"use client";

import { Activity, ArrowRight, Crosshair, Flame, MapPin, Target, Timer, Trophy } from "lucide-react";

import { BallChip, LiveBadge, Panel, StatTile, cx, chipToneFor } from "@/components/ui";
import { ballChip } from "@/lib/cricket/format";
import type { BallDTO, MatchStateDTO } from "@/lib/types";

export function LastSixBalls({ balls }: { balls: BallDTO[] }) {
  const items = balls.slice(-6);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {items.length === 0 ? (
        <span className="text-xs text-slate-500">Waiting for the first delivery…</span>
      ) : (
        items.map((ball) => {
          const chip = ballChip(ball);
          return (
            <span key={ball.seq} className="flex flex-col items-center gap-1">
              <BallChip label={chip.label} tone={chip.tone} />
              <span className="tabular text-[9px] text-slate-500">#{ball.seq}</span>
            </span>
          );
        })
      )}
    </div>
  );
}

export function ThisOverStrip({ balls, overNumber }: { balls: BallDTO[]; overNumber?: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <Timer className="h-3.5 w-3.5 text-pitch-400" aria-hidden />
        Over {overNumber ?? "—"}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {balls.length === 0 ? (
          <span className="text-xs text-slate-500">New over</span>
        ) : (
          balls.map((ball) => {
            const chip = ballChip(ball);
            return <BallChip key={ball.seq} label={chip.label} tone={chip.tone} />;
          })
        )}
      </div>
    </div>
  );
}

export function BattingTable({ state }: { state: MatchStateDTO }) {
  const batters = state.batters.slice(0, 2);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-500/12">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Current batters</caption>
        <thead className="bg-navy-900/80 text-[10px] uppercase tracking-wider text-slate-400">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">Batter</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">R</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">B</th>
            <th scope="col" className="hidden px-2 py-2 text-right font-semibold sm:table-cell">4s</th>
            <th scope="col" className="hidden px-2 py-2 text-right font-semibold sm:table-cell">6s</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">SR</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-500/10">
          {batters.map((batter) => (
            <tr key={batter.name} className={cx("transition", batter.onStrike ? "bg-pitch-500/8" : "bg-navy-900/40")}>
              <th scope="row" className="px-3 py-2.5 font-medium text-slate-100">
                <span className="flex items-center gap-1.5">
                  {batter.name}
                  {batter.onStrike ? <span className="text-pitch-400" title="On strike">*</span> : null}
                  {batter.out ? <span className="text-[10px] font-normal text-slate-500">out</span> : null}
                </span>
              </th>
              <td className="tabular px-2 py-2.5 text-right font-bold text-slate-50 animate-[pop_0.35s_ease]">{batter.runs}</td>
              <td className="tabular px-2 py-2.5 text-right text-slate-300">{batter.balls}</td>
              <td className="tabular hidden px-2 py-2.5 text-right text-slate-300 sm:table-cell">{batter.fours}</td>
              <td className="tabular hidden px-2 py-2.5 text-right text-slate-300 sm:table-cell">{batter.sixes}</td>
              <td className="tabular px-2 py-2.5 text-right text-slate-300">{batter.strikeRate}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BowlingFigures({ state }: { state: MatchStateDTO }) {
  const bowler = state.bowler;
  if (!bowler) return <p className="text-xs text-slate-500">Bowling figures will appear after the first delivery.</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-500/12">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Current bowler</caption>
        <thead className="bg-navy-900/80 text-[10px] uppercase tracking-wider text-slate-400">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">Bowler</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">O</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">M</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">R</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">W</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">Econ</th>
          </tr>
        </thead>
        <tbody>
          <tr className="bg-navy-900/40">
            <th scope="row" className="px-3 py-2.5 font-medium text-slate-100">
              <span className="flex items-center gap-1.5">
                <Crosshair className="h-3.5 w-3.5 text-sky-300" aria-hidden />
                {bowler.name}
              </span>
            </th>
            <td className="tabular px-2 py-2.5 text-right text-slate-300">{bowler.overs}</td>
            <td className="tabular px-2 py-2.5 text-right text-slate-300">{bowler.maidens}</td>
            <td className="tabular px-2 py-2.5 text-right text-slate-300">{bowler.runs}</td>
            <td className="tabular px-2 py-2.5 text-right font-bold text-pitch-300">{bowler.wickets}</td>
            <td className="tabular px-2 py-2.5 text-right text-slate-300">{bowler.economy}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function ChaseMeter({ state }: { state: MatchStateDTO }) {
  const { target, runsNeeded, ballsRemaining, requiredRunRate, runs } = state.score;
  if (target === null || runsNeeded === null || ballsRemaining === null) return null;
  const progress = Math.min(100, Math.round((runs / target) * 100));
  return (
    <div className="rounded-xl border border-amber-400/25 bg-amber-400/6 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-amber-200">
          <Target className="h-3.5 w-3.5" aria-hidden /> Target {target}
        </span>
        <span className="tabular text-amber-100/90">
          Need {runsNeeded} off {ballsRemaining} balls • RRR {requiredRunRate ?? 0}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-navy-950/70" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Chase progress">
        <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-pitch-500 transition-all duration-700" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

export function FeaturedScoreboard({
  state,
  balls,
  compact = false,
}: {
  state: MatchStateDTO;
  balls: BallDTO[];
  compact?: boolean;
}) {
  const currentOverNumber = balls[balls.length - 1]?.over ?? state.currentOver[state.currentOver.length - 1]?.over;
  return (
    <Panel className={cx("relative overflow-hidden", compact ? "p-4" : "p-4 sm:p-6")}>
      <div className="pitch-lines pointer-events-none absolute inset-x-0 top-0 h-24 opacity-40" aria-hidden />
      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{state.match.series}</p>
            <h1 className="font-display mt-1 text-lg font-extrabold tracking-tight text-slate-50 sm:text-2xl">
              {state.match.title}
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
              <MapPin className="h-3.5 w-3.5" aria-hidden /> {state.match.venue}, {state.match.city} • {state.match.format}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <LiveBadge />
            <span className="rounded-lg border border-slate-500/25 bg-navy-900/70 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              Innings {state.innings.inningsNumber}
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-pitch-300">{state.battingTeam}</p>
            <p className="tabular font-display text-4xl font-black text-slate-50 sm:text-5xl">
              {state.score.runs}
              <span className="text-slate-400">/</span>
              {state.score.wickets}
            </p>
            <p className="tabular mt-1 text-xs text-slate-400">
              Overs {state.score.overs} / {state.match.format === "ODI" ? 50 : 20} • CRR {state.score.runRate}
            </p>
          </div>
          <div className="text-xs text-slate-400">
            <p className="font-semibold uppercase tracking-wider text-slate-300">v {state.bowlingTeam}</p>
            <p className="mt-1 flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-amber-300" aria-hidden />
              {state.match.toss}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Run rate" value={state.score.runRate} accent />
          <StatTile label="This innings" value={`${state.score.overs} ov`} hint={`${state.innings.extras} extras`} />
          <StatTile label="Boundaries" value={`${state.batters.reduce((acc, b) => acc + b.fours, 0)}×4 · ${state.batters.reduce((acc, b) => acc + b.sixes, 0)}×6`} hint="at the crease" />
          <StatTile
            label="Next over"
            value={state.nextOverForPrediction ? `Over ${state.nextOverForPrediction}` : "Locked"}
            hint={state.predictionLocked ? "innings closed" : "predictions open"}
          />
        </div>

        <div className="mt-4 space-y-3">
          <ChaseMeter state={state} />
          <div className="rounded-xl border border-slate-500/12 bg-navy-900/50 p-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Last six deliveries</p>
            <div className="flex items-center justify-between gap-3">
              <LastSixBalls balls={balls.length ? balls : state.lastBalls} />
              <span className="tabular hidden text-[10px] text-slate-500 sm:block">seq #{state.lastSeq}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-500/12 bg-navy-900/50 p-3">
            <ThisOverStrip balls={state.currentOver.length ? state.currentOver : balls.slice(-6)} overNumber={currentOverNumber} />
          </div>
        </div>

        {!compact ? (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                <Activity className="h-3.5 w-3.5 text-pitch-400" aria-hidden /> Batting
              </p>
              <BattingTable state={state} />
            </div>
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                <Trophy className="h-3.5 w-3.5 text-sky-300" aria-hidden /> Bowling
              </p>
              <BowlingFigures state={state} />
            </div>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

export function InningsSummaryCard({ state }: { state: MatchStateDTO }) {
  const closed = state.inningsList.filter((innings) => innings.closed || innings.summary);
  if (closed.length === 0) return null;
  return (
    <Panel className="p-4">
      <h3 className="font-display mb-2 flex items-center gap-2 text-sm font-semibold text-slate-100">
        <Trophy className="h-4 w-4 text-gold-400" aria-hidden /> Innings summaries
      </h3>
      <div className="space-y-3">
        {closed.map((innings) => (
          <div key={innings.inningsNumber} className="rounded-lg border border-slate-500/12 bg-navy-900/60 p-3">
            <p className="text-xs font-semibold text-pitch-300">
              {innings.battingTeam} — {innings.runs}/{innings.wickets} ({innings.overs})
            </p>
            {innings.summary ? <p className="mt-1 text-xs leading-relaxed text-slate-300">{innings.summary}</p> : null}
            {innings.highlights?.length ? (
              <ul className="mt-2 space-y-1">
                {innings.highlights.map((highlight, index) => (
                  <li key={index} className="flex gap-1.5 text-[11px] text-slate-400">
                    <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-pitch-500" aria-hidden />
                    {highlight}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
      </div>
    </Panel>
  );
}

export { chipToneFor };
