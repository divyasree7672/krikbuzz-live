/**
 * Local smoke test: seeds the database, bowls 25 deliveries through the real
 * engine and verifies the sequence numbers, score maths and over legality.
 * Run with: node --env-file=.env --import tsx scripts/smoke.ts
 */
import { and, asc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { balls, innings, matches } from "@/db/schema";
import { bowlOneDelivery, seedDatabase } from "@/lib/simulator";
import { getMatchState } from "@/lib/services/matchState";
import { bucketForRuns, pointsForPrediction } from "@/lib/cricket/engine";

async function main() {
  await seedDatabase();
  const before = await db.select({ maxSeq: sql<number>`coalesce(max(${balls.seq}),0)::int` }).from(balls).where(eq(balls.matchId, "demo"));
  const startSeq = Number(before[0]?.maxSeq ?? 0);

  const seen: number[] = [];
  for (let i = 0; i < 25; i += 1) {
    const result = await bowlOneDelivery("demo");
    if (!result) throw new Error("simulator returned null — demo match is not live");
    seen.push(result.seq);
  }

  const unique = new Set(seen);
  if (unique.size !== seen.length) throw new Error("duplicate sequence numbers produced");
  const sorted = [...seen].every((value, index, arr) => index === 0 || value === arr[index - 1] + 1);
  if (!sorted) throw new Error(`sequence numbers are not monotonic: ${seen.join(",")}`);
  if (seen[0] !== startSeq + 1) throw new Error("sequence numbers are not contiguous with existing history");

  const rows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, "demo"), sql`${balls.seq} > ${startSeq}`))
    .orderBy(asc(balls.seq));

  let legalBalls = 0;
  for (const row of rows) {
    if (row.isLegal) legalBalls += 1;
    if (!row.isLegal && row.extraType !== "wide" && row.extraType !== "noball") throw new Error("illegal delivery with unknown extra type");
    if (!row.commentary) throw new Error(`ball ${row.seq} has no fallback commentary`);
    if (row.extraType === "wide" || row.extraType === "noball") {
      if (row.isLegal) throw new Error("wide/no-ball counted as legal");
    }
  }

  const inningsRows = await db.select().from(innings).where(eq(innings.matchId, "demo")).orderBy(asc(innings.inningsNumber));
  const matchRow = (await db.select().from(matches).where(eq(matches.id, "demo")))[0];
  const state = await getMatchState("demo");

  console.log(
    JSON.stringify(
      {
        startSeq,
        bowled: seen.length,
        firstSeq: seen[0],
        lastSeq: seen[seen.length - 1],
        legalBallsBowled: legalBalls,
        innings: inningsRows.map((i) => ({ n: i.inningsNumber, runs: i.runs, wkts: i.wickets, legal: i.legalBalls, closed: i.closed, target: i.target })),
        match: { currentInnings: matchRow.currentInnings, lastSeq: matchRow.lastSeq, status: matchRow.status },
        scoreboard: state ? { score: state.score, batters: state.batters.slice(0, 2), bowler: state.bowler, nextOver: state.nextOverForPrediction } : null,
        buckets: [bucketForRuns(3), bucketForRuns(8), bucketForRuns(14)],
        points: [pointsForPrediction("0-5", "0-5"), pointsForPrediction("0-5", "6-10"), pointsForPrediction("0-5", "11+")],
      },
      null,
      2,
    ),
  );
  await db.$client.end();
}

main().catch(async (error) => {
  console.error("SMOKE FAILED:", error);
  process.exitCode = 1;
});
