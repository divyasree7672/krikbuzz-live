import { and, asc, desc, eq, gt, isNotNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { balls, innings, matches } from "@/db/schema";
import {
  currentOverNumber,
  oversText,
  round1,
  runRate,
  strikeRate,
} from "@/lib/cricket/engine";
import type {
  BallDTO,
  BatterStat,
  BowlerStat,
  InningsDTO,
  MatchStateDTO,
  MatchSummaryDTO,
} from "@/lib/types";

export type BallRow = typeof balls.$inferSelect;
export type MatchRow = typeof matches.$inferSelect;
export type InningsRow = typeof innings.$inferSelect;

export function mapBall(row: BallRow): BallDTO {
  return {
    id: row.id,
    matchId: row.matchId,
    seq: row.seq,
    innings: row.innings,
    over: row.over,
    ball: row.ball,
    batter: row.batter,
    nonStriker: row.nonStriker,
    bowler: row.bowler,
    runs: row.runs,
    extras: row.extras,
    extraType: row.extraType,
    totalRuns: row.totalRuns,
    isLegal: row.isLegal,
    wicket: row.wicket,
    deliveryType: row.deliveryType,
    commentary: row.commentary,
    commentarySource: row.commentarySource,
    timestamp: row.timestamp.toISOString(),
  };
}

export function mapMatch(row: MatchRow): MatchSummaryDTO {
  return {
    id: row.id,
    title: row.title,
    series: row.series,
    format: row.format,
    teamA: row.teamA,
    teamB: row.teamB,
    teamAShort: row.teamAShort,
    teamBShort: row.teamBShort,
    venue: row.venue,
    city: row.city,
    status: row.status,
    featured: row.featured,
    toss: row.toss,
    startsAt: row.startsAt.toISOString(),
    result: row.result,
    currentInnings: row.currentInnings,
    lastSeq: row.lastSeq,
  };
}

export function mapInnings(row: InningsRow): InningsDTO {
  return {
    inningsNumber: row.inningsNumber,
    battingTeam: row.battingTeam,
    bowlingTeam: row.bowlingTeam,
    runs: row.runs,
    wickets: row.wickets,
    legalBalls: row.legalBalls,
    overs: oversText(row.legalBalls),
    extras: row.extras,
    runRate: runRate(row.runs, row.legalBalls),
    target: row.target,
    closed: row.closed,
    summary: row.summary,
    highlights: row.highlights,
  };
}

export async function getMatch(id: string): Promise<MatchRow | null> {
  const rows = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getBallsSince(matchId: string, since: number, limit = 2000): Promise<BallDTO[]> {
  const rows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), gt(balls.seq, since)))
    .orderBy(asc(balls.seq))
    .limit(limit);
  return rows.map(mapBall);
}

export async function getRecentBalls(matchId: string, limit: number, inningsNumber?: number): Promise<BallDTO[]> {
  const condition = inningsNumber
    ? and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber))
    : eq(balls.matchId, matchId);
  const rows = await db.select().from(balls).where(condition).orderBy(desc(balls.seq)).limit(limit);
  return rows.reverse().map(mapBall);
}

export async function getBatterStats(matchId: string, inningsNumber: number): Promise<BatterStat[]> {
  const rows = await db
    .select({
      batter: balls.batter,
      runs: sql<number>`coalesce(sum(${balls.runs}),0)::int`,
      ballsFaced: sql<number>`count(*)::int`,
      fours: sql<number>`coalesce(sum(case when ${balls.runs} = 4 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
      sixes: sql<number>`coalesce(sum(case when ${balls.runs} = 6 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber)))
    .groupBy(balls.batter);
  return rows.map((row) => ({
    name: row.batter,
    runs: Number(row.runs),
    balls: Number(row.ballsFaced),
    fours: Number(row.fours),
    sixes: Number(row.sixes),
    strikeRate: strikeRate(Number(row.runs), Number(row.ballsFaced)),
    out: false,
    onStrike: false,
  }));
}

export async function getDismissedBatters(matchId: string, inningsNumber: number): Promise<Record<string, string>> {
  const rows = await db
    .select({ wicket: balls.wicket })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber), isNotNull(balls.wicket)));
  const map: Record<string, string> = {};
  for (const row of rows) {
    const wicket = row.wicket;
    if (wicket && typeof wicket === "object" && "batterOut" in wicket) {
      map[String((wicket as { batterOut: string }).batterOut)] = String((wicket as { type: string }).type);
    }
  }
  return map;
}

export async function getBowlerStats(matchId: string, inningsNumber: number): Promise<BowlerStat[]> {
  const rows = await db
    .select({
      bowler: balls.bowler,
      legalBalls: sql<number>`coalesce(sum(case when ${balls.isLegal} then 1 else 0 end),0)::int`,
      runs: sql<number>`coalesce(sum(${balls.totalRuns}),0)::int`,
      wickets: sql<number>`coalesce(sum(case when ${balls.wicket} is not null and ${balls.wicket}->>'type' <> 'runout' then 1 else 0 end),0)::int`,
      lastSeq: sql<number>`coalesce(max(${balls.seq}),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber)))
    .groupBy(balls.bowler);

  // maidens: completed overs (6 legal balls) where the bowler conceded nothing
  const overRows = await db
    .select({
      bowler: balls.bowler,
      over: balls.over,
      legalBalls: sql<number>`coalesce(sum(case when ${balls.isLegal} then 1 else 0 end),0)::int`,
      runs: sql<number>`coalesce(sum(${balls.totalRuns}),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber)))
    .groupBy(balls.bowler, balls.over);

  const maidens = new Map<string, number>();
  for (const row of overRows) {
    if (Number(row.legalBalls) === 6 && Number(row.runs) === 0) {
      maidens.set(row.bowler, (maidens.get(row.bowler) ?? 0) + 1);
    }
  }
  const maxSeq = rows.reduce((acc, row) => Math.max(acc, Number(row.lastSeq)), 0);

  return rows
    .map((row) => ({
      name: row.bowler,
      legalBalls: Number(row.legalBalls),
      overs: oversText(Number(row.legalBalls)),
      maidens: maidens.get(row.bowler) ?? 0,
      runs: Number(row.runs),
      wickets: Number(row.wickets),
      economy: runRate(Number(row.runs), Number(row.legalBalls)),
      current: Number(row.lastSeq) === maxSeq,
    }))
    .sort((a, b) => (a.current === b.current ? b.wickets - a.wickets : a.current ? -1 : 1));
}

export async function getOverRuns(matchId: string, inningsNumber: number, overNumber: number): Promise<number> {
  const rows = await db
    .select({ total: sql<number>`coalesce(sum(${balls.totalRuns}),0)::int`, legal: sql<number>`count(*)::int` })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber), eq(balls.over, overNumber)));
  return Number(rows[0]?.total ?? 0);
}

export async function getMatchState(matchId: string): Promise<MatchStateDTO | null> {
  const match = await getMatch(matchId);
  if (!match) return null;

  const inningsRows = await db
    .select()
    .from(innings)
    .where(eq(innings.matchId, matchId))
    .orderBy(asc(innings.inningsNumber));

  const currentInningsNumber = match.currentInnings;
  const currentInningsRow =
    inningsRows.find((row) => row.inningsNumber === currentInningsNumber) ?? inningsRows[inningsRows.length - 1];

  if (!currentInningsRow) {
    return {
      match: mapMatch(match),
      live: false,
      lastSeq: match.lastSeq,
      innings: {
        inningsNumber: 1,
        battingTeam: match.teamA,
        bowlingTeam: match.teamB,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: "0.0",
        extras: 0,
        runRate: 0,
        target: null,
        closed: false,
        summary: null,
        highlights: null,
      },
      inningsList: [],
      score: {
        runs: 0,
        wickets: 0,
        overs: "0.0",
        legalBalls: 0,
        runRate: 0,
        target: null,
        runsNeeded: null,
        ballsRemaining: null,
        requiredRunRate: null,
      },
      battingTeam: match.teamA,
      bowlingTeam: match.teamB,
      batters: [],
      bowler: null,
      currentOver: [],
      lastBalls: [],
      recentCommentary: [],
      nextOverForPrediction: null,
      predictionLocked: true,
    };
  }

  const liveState = match.liveState;
  const batterStats = await getBatterStats(matchId, currentInningsNumber);
  const dismissed = await getDismissedBatters(matchId, currentInningsNumber);
  const bowlerStats = await getBowlerStats(matchId, currentInningsNumber);
  const recent = await getRecentBalls(matchId, 24);

  const striker = liveState?.striker ?? batterStats[0]?.name ?? "";
  const nonStriker = liveState?.nonStriker ?? batterStats[1]?.name ?? "";

  const statFor = (name: string): BatterStat => {
    const found = batterStats.find((b) => b.name === name);
    return (
      found ?? {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        onStrike: false,
      }
    );
  };

  const strikerStat = { ...statFor(striker), onStrike: true, out: false };
  const nonStrikerStat = { ...statFor(nonStriker), onStrike: false, out: false };
  const others = batterStats
    .filter((b) => b.name !== striker && b.name !== nonStriker)
    .map((b) => ({ ...b, out: Boolean(dismissed[b.name]), onStrike: false }))
    .sort((a, b) => Number(b.out) - Number(a.out) || b.runs - a.runs);

  const currentOverNo = currentOverNumber(currentInningsRow.legalBalls);
  const currentOver = recent.filter((b) => b.innings === currentInningsNumber && b.over === currentOverNo);
  const overStarted = currentOver.length > 0;

  const inningsClosed = currentInningsRow.closed || match.status !== "live";
  const nextOverForPrediction = inningsClosed ? null : overStarted ? currentOverNo + 1 : currentOverNo;

  const target = currentInningsRow.target ?? null;
  const runsNeeded = target !== null ? Math.max(0, target - currentInningsRow.runs) : null;
  const ballsRemaining =
    target !== null ? Math.max(0, match.totalOvers * 6 - currentInningsRow.legalBalls) : null;

  return {
    match: mapMatch(match),
    live: match.status === "live",
    lastSeq: match.lastSeq,
    innings: mapInnings(currentInningsRow),
    inningsList: inningsRows.map(mapInnings),
    score: {
      runs: currentInningsRow.runs,
      wickets: currentInningsRow.wickets,
      overs: oversText(currentInningsRow.legalBalls),
      legalBalls: currentInningsRow.legalBalls,
      runRate: runRate(currentInningsRow.runs, currentInningsRow.legalBalls),
      target,
      runsNeeded,
      ballsRemaining,
      requiredRunRate: runsNeeded !== null && ballsRemaining ? round1((runsNeeded / ballsRemaining) * 6) : null,
    },
    battingTeam: currentInningsRow.battingTeam,
    bowlingTeam: currentInningsRow.bowlingTeam,
    batters: [strikerStat, nonStrikerStat, ...others],
    bowler: bowlerStats.find((b) => b.name === liveState?.bowler) ?? bowlerStats[0] ?? null,
    currentOver,
    lastBalls: recent.slice(-6),
    recentCommentary: [...recent].reverse().slice(0, 12),
    nextOverForPrediction,
    predictionLocked: inningsClosed,
  };
}
