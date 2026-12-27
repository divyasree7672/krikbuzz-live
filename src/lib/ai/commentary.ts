import type { BallDTO } from "@/lib/types";
import { complete } from "@/lib/ai/provider";

/**
 * AI ball commentary.
 *
 * Rules enforced here:
 *  - the model only receives the actual delivery record (no invented stats)
 *  - generation is async / fire-and-forget and never blocks the scoreboard
 *  - a deterministic template fallback is used immediately and whenever the
 *    AI provider is unavailable or fails.
 */

const COMMENTARY_SYSTEM = `You are a professional cricket commentator for Krikbuzz Live.
Write ONE short, punchy commentary line (max 22 words) for the delivery data you are given.
Use only the facts provided. Never invent player statistics, career records, match results,
venue details or anything not present in the data. No emojis, no hashtags, no quotes around the line.
Vary sentence structure and energy: a dot ball is tense, a six is explosive, a wicket is dramatic.`;

export type CommentaryFacts = Pick<
  BallDTO,
  "innings" | "over" | "ball" | "batter" | "bowler" | "runs" | "extras" | "extraType" | "totalRuns" | "wicket"
>;

export function fallbackCommentary(ball: CommentaryFacts, context: { runs: number; wickets: number; overs: string }): string {
  const { batter, bowler, over, ball: ballInOver, runs, extras, extraType, wicket, totalRuns } = ball;
  const when = `${over}.${ballInOver}`;

  if (wicket) {
    const kind = wicket.type;
    if (kind === "runout") return `${when} — RUN OUT! ${wicket.batterOut} is short of the crease and the Warriors review is of no use. Big breakthrough.`;
    if (kind === "caught") return `${when} — CAUGHT! ${batter} holes out to the fielder off ${bowler}'s bowling, and that is a huge wicket.`;
    if (kind === "bowled") return `${when} — BOWLED HIM! ${bowler} crashes through the defence of ${batter}. Timber!`;
    if (kind === "lbw") return `${when} — LBW! ${bowler} traps ${batter} plumb in front. The finger goes up.`;
    return `${when} — STUMPED! ${batter} is beaten by ${bowler} and the keeper does the rest.`;
  }
  if (extraType === "wide") return `${when} — wide down the leg side, ${bowler} sprays it, ${totalRuns} extra to the total.`;
  if (extraType === "noball") return `${when} — no ball! ${bowler} oversteps and ${batter} puts it away for ${runs}. Free hit to follow.`;
  if (extraType === "bye" || extraType === "legbye")
    return `${when} — ${totalRuns} ${extraType === "bye" ? "byes" : "leg byes"} as the keeper can't collect, they scamper through.`;
  if (runs === 6) return `${when} — SIX! ${batter} launches ${bowler} over the ropes, what a strike!`;
  if (runs === 4) return `${when} — FOUR! ${batter} times it beautifully through the gap off ${bowler}.`;
  if (runs === 0) return `${when} — dot ball, ${bowler} keeps ${batter} quiet. ${context.runs}/${context.wickets} after ${context.overs}.`;
  if (runs === 1) return `${when} — pushed to the on side and ${batter} scampers through for a single.`;
  if (runs === 2) return `${when} — worked into the gap, they come back for the second run.`;
  return `${when} — ${runs} runs off ${bowler} to ${batter}, the innings keeps moving.`;
}

export function buildCommentaryPrompt(
  ball: BallDTO,
  context: { battingTeam: string; bowlingTeam: string; runs: number; wickets: number; overs: string; runRate: number },
): string {
  const facts = [
    `Ball: over ${ball.over}, delivery ${ball.ball} of innings ${ball.innings}`,
    `Batting team: ${context.battingTeam}`,
    `Bowler: ${ball.bowler}`,
    `Batter on strike: ${ball.batter}`,
    `Result: ${describeOutcome(ball)}`,
    `Score after the ball: ${context.runs}/${context.wickets} (${context.overs} overs, run rate ${context.runRate})`,
    ball.wicket ? `Wicket: ${ball.wicket.type}, batter out: ${ball.wicket.batterOut}` : "Wicket: none",
  ].join("\n");
  return `Write the commentary line for this delivery.\n${facts}`;
}

function describeOutcome(ball: BallDTO): string {
  if (ball.wicket) return `wicket (${ball.wicket.type})`;
  if (ball.extraType === "wide") return `wide, ${ball.totalRuns} extra run(s)`;
  if (ball.extraType === "noball") return `no ball, ${ball.runs} off the bat`;
  if (ball.extraType === "bye" || ball.extraType === "legbye") return `${ball.totalRuns} ${ball.extraType}s`;
  if (ball.runs === 0) return "dot ball";
  if (ball.runs === 4) return "FOUR runs";
  if (ball.runs === 6) return "SIX runs";
  return `${ball.runs} run(s)`;
}

/** Sanitises a model response into a single safe commentary line. */
export function cleanCommentary(raw: string): string {
  const single = raw
    .replace(/["'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = single.split(/(?<=[.!?])\s+/).filter(Boolean);
  let line = sentences[0] ?? single;
  // keep short exclamations together with the sentence that follows them
  for (let index = 1; index < sentences.length && line.length < 14; index += 1) {
    line = `${line} ${sentences[index]}`;
  }
  return line.slice(0, 220);
}

export async function generateAiCommentary(
  ball: BallDTO,
  context: { battingTeam: string; bowlingTeam: string; runs: number; wickets: number; overs: string; runRate: number },
): Promise<{ text: string; source: "ai" | "fallback" }> {
  const raw = await complete({
    system: COMMENTARY_SYSTEM,
    prompt: buildCommentaryPrompt(ball, context),
    maxTokens: 90,
    temperature: 0.9,
  });
  if (!raw) return { text: fallbackCommentary(ball, context), source: "fallback" };
  return { text: cleanCommentary(raw), source: "ai" };
}
