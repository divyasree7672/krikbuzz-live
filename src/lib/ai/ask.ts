import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { balls, innings, matches } from "@/db/schema";
import { complete } from "@/lib/ai/provider";
import { oversText, runRate, strikeRate } from "@/lib/cricket/engine";
import { getMatch } from "@/lib/services/matchState";

/**
 * "Ask the Match" — a strictly grounded AI answer.
 *
 * Every fact is first computed from PostgreSQL, serialised into the prompt and
 * the model is instructed to answer *only* from that block. When the model is
 * unavailable (no key / failure) a deterministic answer is produced from the
 * same verified facts, so the feature never fabricates and never breaks.
 */

export type GroundedContext = {
  generatedAt: string;
  match: {
    id: string;
    title: string;
    status: string;
    format: string;
    venue: string;
    currentInnings: number;
    toss: string;
    result: string | null;
  };
  innings: {
    number: number;
    battingTeam: string;
    bowlingTeam: string;
    runs: number;
    wickets: number;
    overs: string;
    legalBalls: number;
    runRate: number;
    extras: number;
    target: number | null;
    closed: boolean;
    summary: string | null;
  }[];
  currentBatters: { name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number; onStrike: boolean }[];
  dismissedBatters: { name: string; how: string }[];
  currentBowler: { name: string; overs: string; runs: number; wickets: number; economy: number } | null;
  bowlers: { name: string; overs: string; runs: number; wickets: number; economy: number }[];
  topScorers: { name: string; runs: number; balls: number; strikeRate: number }[];
  lastSixDeliveries: { over: string; batter: string; bowler: string; result: string; runs: number; total: number }[];
  lastOverRuns: number | null;
  boundaries: { fours: number; sixes: number };
  wickets: { batter: string; bowler: string; type: string; over: string }[];
  partnership: { runs: number; balls: number } | null;
  predictionWindow: { innings: number; nextOver: number | null; locked: boolean };
};

export async function buildGroundedContext(matchId: string): Promise<GroundedContext | null> {
  const match = await getMatch(matchId);
  if (!match) return null;

  const inningsRows = await db
    .select()
    .from(innings)
    .where(eq(innings.matchId, matchId))
    .orderBy(innings.inningsNumber);

  const currentNumber = match.currentInnings;
  const liveState = match.liveState;

  const batterRows = await db
    .select({
      name: balls.batter,
      runs: sql<number>`coalesce(sum(${balls.runs}),0)::int`,
      faced: sql<number>`count(*)::int`,
      fours: sql<number>`coalesce(sum(case when ${balls.runs}=4 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
      sixes: sql<number>`coalesce(sum(case when ${balls.runs}=6 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
      lastSeq: sql<number>`coalesce(max(${balls.seq}),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, currentNumber)))
    .groupBy(balls.batter);

  const bowlerRows = await db
    .select({
      name: balls.bowler,
      runs: sql<number>`coalesce(sum(${balls.totalRuns}),0)::int`,
      legalBalls: sql<number>`coalesce(sum(case when ${balls.isLegal} then 1 else 0 end),0)::int`,
      wickets: sql<number>`coalesce(sum(case when ${balls.wicket} is not null and ${balls.wicket}->>'type' <> 'runout' then 1 else 0 end),0)::int`,
      lastSeq: sql<number>`coalesce(max(${balls.seq}),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, currentNumber)))
    .groupBy(balls.bowler);

  const wicketRows = await db
    .select({ wicket: balls.wicket, bowler: balls.bowler, over: balls.over, ball: balls.ball })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, currentNumber), sql`${balls.wicket} is not null`));

  const boundaryRows = await db
    .select({
      fours: sql<number>`coalesce(sum(case when ${balls.runs}=4 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
      sixes: sql<number>`coalesce(sum(case when ${balls.runs}=6 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, currentNumber)));

  const recentRows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, currentNumber)))
    .orderBy(sql`${balls.seq} desc`)
    .limit(6);

  const currentInningsRow = inningsRows.find((row) => row.inningsNumber === currentNumber);
  const currentOverNo = currentInningsRow ? Math.floor(currentInningsRow.legalBalls / 6) + 1 : 1;
  const lastOverRunsRow = await db
    .select({ total: sql<number>`coalesce(sum(${balls.totalRuns}),0)::int` })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, currentNumber), eq(balls.over, currentOverNo - 1)));

  const striker = liveState?.striker ?? null;
  const bowlers = bowlerRows.map((row) => ({
    name: row.name,
    overs: oversText(Number(row.legalBalls)),
    runs: Number(row.runs),
    wickets: Number(row.wickets),
    economy: runRate(Number(row.runs), Number(row.legalBalls)),
    legalBalls: Number(row.legalBalls),
  }));
  const currentBowler =
    bowlers.find((b) => b.name === liveState?.bowler) ??
    [...bowlers].sort((a, b) => b.runs - a.runs)[0] ??
    null;

  const currentBatters = [striker, liveState?.nonStriker]
    .filter((name): name is string => Boolean(name))
    .map((name) => {
      const row = batterRows.find((b) => b.name === name);
      const runs = Number(row?.runs ?? 0);
      const faced = Number(row?.faced ?? 0);
      return {
        name,
        runs,
        balls: faced,
        fours: Number(row?.fours ?? 0),
        sixes: Number(row?.sixes ?? 0),
        strikeRate: strikeRate(runs, faced),
        onStrike: name === striker,
      };
    });

  const partnershipSeq = recentRows.length ? Number(recentRows[0].seq) : 0;
  const partnershipRow = await db
    .select({
      runs: sql<number>`coalesce(sum(${balls.totalRuns}),0)::int`,
      count: sql<number>`count(*)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, currentNumber), sql`${balls.seq} > ${partnershipSeq - 12}`));

  return {
    generatedAt: new Date().toISOString(),
    match: {
      id: match.id,
      title: match.title,
      status: match.status,
      format: match.format,
      venue: `${match.venue}, ${match.city}`,
      currentInnings: currentNumber,
      toss: match.toss,
      result: match.result,
    },
    innings: inningsRows.map((row) => ({
      number: row.inningsNumber,
      battingTeam: row.battingTeam,
      bowlingTeam: row.bowlingTeam,
      runs: row.runs,
      wickets: row.wickets,
      overs: oversText(row.legalBalls),
      legalBalls: row.legalBalls,
      runRate: runRate(row.runs, row.legalBalls),
      extras: row.extras,
      target: row.target,
      closed: row.closed,
      summary: row.summary,
    })),
    currentBatters,
    dismissedBatters: wicketRows
      .filter((row) => row.wicket && typeof row.wicket === "object")
      .map((row) => ({
        name: String((row.wicket as { batterOut: string }).batterOut),
        how: String((row.wicket as { type: string }).type),
      })),
    currentBowler: currentBowler
      ? { name: currentBowler.name, overs: currentBowler.overs, runs: currentBowler.runs, wickets: currentBowler.wickets, economy: currentBowler.economy }
      : null,
    bowlers: bowlers.map(({ legalBalls: _lb, ...rest }) => rest),
    topScorers: [...batterRows]
      .sort((a, b) => Number(b.runs) - Number(a.runs))
      .slice(0, 5)
      .map((row) => ({
        name: row.name,
        runs: Number(row.runs),
        balls: Number(row.faced),
        strikeRate: strikeRate(Number(row.runs), Number(row.faced)),
      })),
    lastSixDeliveries: [...recentRows].reverse().map((row) => ({
      over: `${row.over}.${row.ball}`,
      batter: row.batter,
      bowler: row.bowler,
      result: row.wicket
        ? `WICKET (${String((row.wicket as { type: string }).type)})`
        : row.extraType
          ? `${row.extraType} (+${row.extras})`
          : `${row.runs} run${row.runs === 1 ? "" : "s"}`,
      runs: row.runs,
      total: row.totalRuns,
    })),
    lastOverRuns: lastOverRunsRow[0] ? Number(lastOverRunsRow[0].total) : null,
    boundaries: { fours: Number(boundaryRows[0]?.fours ?? 0), sixes: Number(boundaryRows[0]?.sixes ?? 0) },
    wickets: wicketRows
      .filter((row) => row.wicket && typeof row.wicket === "object")
      .map((row) => ({
        batter: String((row.wicket as { batterOut: string }).batterOut),
        bowler: row.bowler,
        type: String((row.wicket as { type: string }).type),
        over: `${row.over}.${row.ball}`,
      })),
    partnership: partnershipRow[0]
      ? { runs: Number(partnershipRow[0].runs), balls: Number(partnershipRow[0].count) }
      : null,
    predictionWindow: {
      innings: currentNumber,
      nextOver: currentInningsRow && !currentInningsRow.closed ? currentOverNo : null,
      locked: Boolean(currentInningsRow?.closed) || match.status !== "live",
    },
  };
}

const ASK_SYSTEM = `You are "Ask the Match", the in-app cricket analyst for Krikbuzz Live.
You are given a VERIFIED MATCH FACTS block computed directly from the match database.
Rules:
1. Answer using ONLY facts in that block. Never invent, estimate or recall outside statistics.
2. If the answer is not present in the facts, reply exactly that the information is unavailable in the live match data.
3. If the question is not about this cricket match (general knowledge, other sports, code, opinions about people), politely decline and say you can only answer questions about this match.
4. Be concise: 1-3 sentences, plain text, no markdown, no bullet symbols.
5. Quote real numbers (runs, wickets, overs, run rate, names) exactly as given.`;

/** Deterministic answer used when no AI key is configured or the call fails. */
export function groundedFallbackAnswer(question: string, ctx: GroundedContext): string {
  const q = question.toLowerCase();

  // Off-topic guard: this assistant only ever talks about *this* match.
  const MATCH_TOPIC =
    /(runs?|scor(e|es|ing)|wickets?|batters?|batting|bowlers?|bowling|overs?|targets?|six(es)?|fours?|boundar(y|ies)|strike rate|partnership|venue|toss|innings|cricket|\bballs?\b|chase|match(es)?|teams?|top scor|who is|what happened|required rate|economy|maidens?|crr|rrr)/;
  if (!MATCH_TOPIC.test(q)) {
    return "I can only answer questions about this match — try asking about the score, the top scorer, wickets, the run rate, who is batting or bowling, or what happened in the last over.";
  }
  const inn = ctx.innings[ctx.innings.length - 1];
  const striker = ctx.currentBatters.find((b) => b.onStrike) ?? ctx.currentBatters[0];
  const nonStriker = ctx.currentBatters.find((b) => !b.onStrike);
  const bowler = ctx.currentBowler;
  const top = ctx.topScorers[0];

  if (/(top scor|highest scor|most runs|best batter)/.test(q)) {
    return top
      ? `${top.name} is the top scorer with ${top.runs} runs off ${top.balls} balls (strike rate ${top.strikeRate}).`
      : "Batting data is unavailable for this innings so far.";
  }
  if (/(how many wicket|wickets fallen|wickets lost)/.test(q)) {
    return inn ? `${inn.battingTeam} have lost ${inn.wickets} wicket${inn.wickets === 1 ? "" : "s"} in this innings.` : "Wicket data is unavailable.";
  }
  if (/(run rate|scoring rate|crr|rrr)/.test(q)) {
    if (!inn) return "Run rate is unavailable.";
    if (/required|rrr/.test(q)) {
      const chase = ctx.innings.find((i) => i.target !== null);
      if (!chase) return "There is no chase in progress, so a required run rate is unavailable.";
      const ballsLeft = Math.max(0, 20 * 6 - chase.legalBalls);
      const needed = Math.max(0, (chase.target ?? 0) - chase.runs);
      return `The required run rate is ${ballsLeft ? Math.round((needed / ballsLeft) * 60) / 10 : 0} — ${needed} runs needed from ${ballsLeft} balls.`;
    }
    return `The current run rate is ${inn.runRate} runs per over (${inn.runs}/${inn.wickets} in ${inn.overs} overs).`;
  }
  if (/(batting right now|who is batting|current batter|at the crease|striker)/.test(q)) {
    if (!striker) return "The current batters are unavailable.";
    return `${striker.name} is on strike with ${striker.runs} off ${striker.balls}${
      nonStriker ? `, and ${nonStriker.name} is at the non-striker's end on ${nonStriker.runs} off ${nonStriker.balls}` : ""
    }.`;
  }
  if (/(bowling right now|who is bowling|current bowler)/.test(q)) {
    return bowler
      ? `${bowler.name} is bowling: ${bowler.overs} overs, ${bowler.runs} runs, ${bowler.wickets} wickets, economy ${bowler.economy}.`
      : "The current bowler is unavailable.";
  }
  if (/(how many runs|score|total runs|team score)/.test(q)) {
    if (!inn) return "The score is unavailable.";
    return `${inn.battingTeam} are ${inn.runs}/${inn.wickets} after ${inn.overs} overs (run rate ${inn.runRate}).`;
  }
  if (/(last over|previous over)/.test(q)) {
    return ctx.lastOverRuns !== null
      ? `The last completed over produced ${ctx.lastOverRuns} run${ctx.lastOverRuns === 1 ? "" : "s"}.`
      : "The previous over is not available yet in this innings.";
  }
  if (/(sixes|fours|boundaries|boundary)/.test(q)) {
    return `This innings has ${ctx.boundaries.fours} fours and ${ctx.boundaries.sixes} sixes so far.`;
  }
  if (/(last ball|last six|recent ball|just happened)/.test(q)) {
    const last = ctx.lastSixDeliveries[ctx.lastSixDeliveries.length - 1];
    return last
      ? `The last delivery was over ${last.over}, ${last.bowler} to ${last.batter}: ${last.result}.`
      : "No deliveries have been recorded yet.";
  }
  if (/(target|chase|need to win|runs needed)/.test(q)) {
    const chase = ctx.innings.find((i) => i.target !== null);
    if (!chase || chase.target === null) return "There is no chase target available for this innings yet.";
    return `${chase.battingTeam} need ${Math.max(0, chase.target - chase.runs)} runs to win, currently ${chase.runs}/${chase.wickets} in ${chase.overs} overs.`;
  }
  if (/(venue|where|toss|who won the toss)/.test(q)) {
    return /toss/.test(q) ? ctx.match.toss : `The match is being played at ${ctx.match.venue}.`;
  }
  if (/(partnership)/.test(q)) {
    return ctx.partnership
      ? `The current partnership is ${ctx.partnership.runs} runs from ${ctx.partnership.balls} balls.`
      : "Partnership data is unavailable.";
  }
  if (/(summary|how is the match|situation)/.test(q)) {
    return inn
      ? `${ctx.match.title}: ${inn.battingTeam} are ${inn.runs}/${inn.wickets} after ${inn.overs} overs at ${inn.runRate} an over, with ${striker ? `${striker.name} on strike` : "the innings underway"}.`
      : "A match summary is unavailable right now.";
  }
  return `Here is the verified match position: ${inn ? `${inn.battingTeam} ${inn.runs}/${inn.wickets} in ${inn.overs} overs (RR ${inn.runRate})` : "innings data unavailable"}${
    striker ? `, ${striker.name} batting on ${striker.runs}` : ""
  }${bowler ? `, ${bowler.name} bowling ${bowler.wickets}/${bowler.runs}` : ""}. Ask me about the score, top scorer, wickets, run rate, current batters or bowler, the last over or the chase.`;
}

export async function askTheMatch(matchId: string, question: string): Promise<{ answer: string; grounded: boolean }> {
  const ctx = await buildGroundedContext(matchId);
  if (!ctx) {
    return { answer: "That match is not available in the Krikbuzz Live database.", grounded: false };
  }
  const facts = JSON.stringify(ctx, null, 0);
  const raw = await complete({
    system: ASK_SYSTEM,
    prompt: `VERIFIED MATCH FACTS (from PostgreSQL, do not add anything else):\n${facts}\n\nFan question: ${question}`,
    maxTokens: 220,
    temperature: 0.2,
  });
  if (!raw) return { answer: groundedFallbackAnswer(question, ctx), grounded: true };
  return { answer: raw.replace(/\s+/g, " ").trim().slice(0, 600), grounded: true };
}

export { matches };
