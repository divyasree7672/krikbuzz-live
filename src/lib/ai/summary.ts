import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { balls, innings, matchEvents } from "@/db/schema";
import { complete } from "@/lib/ai/provider";
import { oversText, runRate } from "@/lib/cricket/engine";
import { publish } from "@/lib/realtime/bus";

export type InningsCloseInfo = {
  runs: number;
  wickets: number;
  legalBalls: number;
  battingTeam: string;
  bowlingTeam: string;
  chaseWon: boolean;
  nextInnings: number;
};

const SUMMARY_SYSTEM = `You are the Krikbuzz Live match reporter.
Write a concise innings summary (2 sentences, max 55 words) plus exactly three short bullet highlights.
Use ONLY the statistics provided. Never invent numbers, records, player history or events that are not listed.
Reply with strict JSON: {"summary": "...", "highlights": ["...", "...", "..."]}`;

/** Deterministic highlights so the feature works even without an AI key. */
export function buildFallbackSummary(info: InningsCloseInfo, facts: SummaryFacts): { summary: string; highlights: string[] } {
  const top = facts.topScorer;
  const bowler = facts.bestBowler;
  const boundaryCount = facts.fours + facts.sixes;
  const extras = facts.extras;
  const rate = runRate(info.runs, info.legalBalls);
  const summary = `${info.battingTeam} finished on ${info.runs}/${info.wickets} from ${oversText(
    info.legalBalls,
  )} overs at ${rate} an over${top ? `, powered by ${top.name}'s ${top.runs} off ${top.balls}` : ""}${
    bowler ? `, while ${bowler.name} returned ${bowler.wickets}/${bowler.runs}` : ""
  }.`;
  const highlights = [
    top ? `${top.name} top-scored with ${top.runs} (${top.balls} balls, ${top.fours}x4, ${top.sixes}x6).` : `${info.runs} runs came at ${rate} per over.`,
    bowler ? `${bowler.name} was the pick of the attack with ${bowler.wickets}/${bowler.runs} in ${oversText(bowler.legalBalls)}.` : `The attack shared ${info.wickets} wickets.`,
    `${boundaryCount} boundaries (${facts.fours} fours, ${facts.sixes} sixes) and ${extras} extras in the innings.`,
  ].slice(0, 3);
  return { summary, highlights };
}

export type SummaryFacts = {
  topScorer: { name: string; runs: number; balls: number; fours: number; sixes: number } | null;
  bestBowler: { name: string; wickets: number; runs: number; legalBalls: number } | null;
  fours: number;
  sixes: number;
  extras: number;
};

async function collectFacts(matchId: string, inningsNumber: number): Promise<SummaryFacts> {
  const batters = await db
    .select({
      name: balls.batter,
      runs: sql<number>`coalesce(sum(${balls.runs}),0)::int`,
      faced: sql<number>`count(*)::int`,
      fours: sql<number>`coalesce(sum(case when ${balls.runs}=4 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
      sixes: sql<number>`coalesce(sum(case when ${balls.runs}=6 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber)))
    .groupBy(balls.batter);

  const bowlers = await db
    .select({
      name: balls.bowler,
      runs: sql<number>`coalesce(sum(${balls.totalRuns}),0)::int`,
      legalBalls: sql<number>`coalesce(sum(case when ${balls.isLegal} then 1 else 0 end),0)::int`,
      wickets: sql<number>`coalesce(sum(case when ${balls.wicket} is not null and ${balls.wicket}->>'type' <> 'runout' then 1 else 0 end),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber)))
    .groupBy(balls.bowler);

  const totals = await db
    .select({
      fours: sql<number>`coalesce(sum(case when ${balls.runs}=4 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
      sixes: sql<number>`coalesce(sum(case when ${balls.runs}=6 and ${balls.extraType} is null then 1 else 0 end),0)::int`,
      extras: sql<number>`coalesce(sum(${balls.extras}),0)::int`,
    })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.innings, inningsNumber)));

  const topScorer = [...batters].sort((a, b) => Number(b.runs) - Number(a.runs))[0];
  const bestBowler = [...bowlers].sort((a, b) => Number(b.wickets) - Number(a.wickets) || Number(a.runs) - Number(b.runs))[0];

  return {
    topScorer: topScorer
      ? { name: topScorer.name, runs: Number(topScorer.runs), balls: Number(topScorer.faced), fours: Number(topScorer.fours), sixes: Number(topScorer.sixes) }
      : null,
    bestBowler: bestBowler
      ? { name: bestBowler.name, wickets: Number(bestBowler.wickets), runs: Number(bestBowler.runs), legalBalls: Number(bestBowler.legalBalls) }
      : null,
    fours: Number(totals[0]?.fours ?? 0),
    sixes: Number(totals[0]?.sixes ?? 0),
    extras: Number(totals[0]?.extras ?? 0),
  };
}

/** Generates + stores the AI innings summary with three key highlights. */
export async function generateMatchHighlights(
  matchId: string,
  inningsNumber: number,
  info: InningsCloseInfo,
): Promise<void> {
  try {
    const facts = await collectFacts(matchId, inningsNumber);
    const fallback = buildFallbackSummary(info, facts);

    const prompt = [
      `Innings ${inningsNumber} of a T20 match has just ended.`,
      `Batting team: ${info.battingTeam}. Bowling team: ${info.bowlingTeam}.`,
      `Total: ${info.runs}/${info.wickets} in ${oversText(info.legalBalls)} overs (run rate ${runRate(info.runs, info.legalBalls)}).`,
      `Extras conceded: ${facts.extras}. Fours: ${facts.fours}. Sixes: ${facts.sixes}.`,
      facts.topScorer
        ? `Top scorer: ${facts.topScorer.name} — ${facts.topScorer.runs} runs from ${facts.topScorer.balls} balls (${facts.topScorer.fours} fours, ${facts.topScorer.sixes} sixes).`
        : "Top scorer: unavailable.",
      facts.bestBowler
        ? `Best bowling: ${facts.bestBowler.name} — ${facts.bestBowler.wickets}/${facts.bestBowler.runs} in ${oversText(facts.bestBowler.legalBalls)}.`
        : "Best bowling: unavailable.",
      info.chaseWon ? "The chasing team won the match." : info.nextInnings === 2 ? `Target set: ${info.runs + 1}.` : "The match cycle restarts with a fresh innings.",
    ].join("\n");

    const raw = await complete({ system: SUMMARY_SYSTEM, prompt, maxTokens: 220, temperature: 0.6 });
    let summary = fallback.summary;
    let highlights = fallback.highlights;
    if (raw) {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]) as { summary?: string; highlights?: string[] };
          if (typeof parsed.summary === "string" && parsed.summary.trim().length > 8) summary = parsed.summary.trim().slice(0, 400);
          if (Array.isArray(parsed.highlights) && parsed.highlights.length >= 3) {
            highlights = parsed.highlights.slice(0, 3).map((h) => String(h).trim().slice(0, 160));
          }
        } catch {
          /* keep deterministic fallback */
        }
      }
    }

    await db
      .update(innings)
      .set({ summary, highlights })
      .where(and(eq(innings.matchId, matchId), eq(innings.inningsNumber, inningsNumber)));
    await db.insert(matchEvents).values({
      matchId,
      innings: inningsNumber,
      type: "innings-summary",
      payload: { summary, highlights, runs: info.runs, wickets: info.wickets },
    });
    publish(matchId, { type: "innings-summary", matchId, innings: inningsNumber, summary, highlights });
  } catch (error) {
    console.error("[krikbuzz:summary] failed:", error instanceof Error ? error.message : error);
  }
}
