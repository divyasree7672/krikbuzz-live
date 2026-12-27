import { and, asc, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { predictionResults, predictions } from "@/db/schema";
import { bucketForRuns, isBucket, pointsForPrediction } from "@/lib/cricket/engine";
import type { Bucket } from "@/lib/cricket/engine";
import { publish } from "@/lib/realtime/bus";
import type { PredictionDTO } from "@/lib/types";

export function mapPrediction(row: typeof predictions.$inferSelect): PredictionDTO {
  return {
    id: row.id,
    innings: row.innings,
    over: row.over,
    bucket: row.bucket,
    actualRuns: row.actualRuns,
    actualBucket: row.actualBucket,
    points: row.points,
    status: row.status,
    username: row.username,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Scores every prediction for a completed over.
 * Exact bucket = 10 points, adjacent bucket = 3 points, otherwise 0.
 * Idempotent: predictions already marked `scored` are skipped.
 */
export async function scoreOver(
  matchId: string,
  inningsNumber: number,
  overNumber: number,
  overRuns: number,
): Promise<PredictionDTO[]> {
  const actualBucket = bucketForRuns(overRuns);
  const rows = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.matchId, matchId),
        eq(predictions.innings, inningsNumber),
        eq(predictions.over, overNumber),
        eq(predictions.status, "pending"),
      ),
    );

  const scored: PredictionDTO[] = [];
  for (const row of rows) {
    if (!isBucket(row.bucket)) continue;
    const points = pointsForPrediction(row.bucket as Bucket, actualBucket);
    await db
      .update(predictions)
      .set({ actualRuns: overRuns, actualBucket, points, status: "scored" })
      .where(eq(predictions.id, row.id));
    await db
      .insert(predictionResults)
      .values({
        predictionId: row.id,
        matchId,
        userId: row.userId,
        username: row.username,
        innings: inningsNumber,
        over: overNumber,
        predictedBucket: row.bucket,
        actualRuns: overRuns,
        actualBucket,
        points,
      })
      .onConflictDoNothing();
    scored.push(mapPrediction({ ...row, actualRuns: overRuns, actualBucket, points, status: "scored" }));
  }

  if (scored.length > 0) {
    publish(matchId, {
      type: "over-end",
      matchId,
      innings: inningsNumber,
      over: overNumber,
      runs: overRuns,
      results: scored,
    });
  }
  return scored;
}

export type LeaderboardRow = {
  rank: number;
  userId: string;
  username: string;
  totalPoints: number;
  correctPredictions: number;
  totalPredictions: number;
  accuracy: number;
};

const pointsSum = sql<number>`coalesce(sum(${predictions.points}), 0)::int`;
const correctSum = sql<number>`coalesce(sum(case when ${predictions.status} = 'scored' and ${predictions.actualBucket} = ${predictions.bucket} then 1 else 0 end), 0)::int`;
const scoredSum = sql<number>`coalesce(sum(case when ${predictions.status} = 'scored' then 1 else 0 end), 0)::int`;

export async function getLeaderboard(matchId: string, limit = 50): Promise<LeaderboardRow[]> {
  const rows = await db
    .select({
      userId: predictions.userId,
      username: sql<string>`max(${predictions.username})`,
      totalPoints: pointsSum,
      correctPredictions: correctSum,
      totalPredictions: scoredSum,
    })
    .from(predictions)
    .where(eq(predictions.matchId, matchId))
    .groupBy(predictions.userId)
    .orderBy(desc(pointsSum), desc(correctSum), asc(sql<string>`max(${predictions.username})`))
    .limit(limit);

  return rows.map((row, index) => {
    const scored = Number(row.totalPredictions);
    const correct = Number(row.correctPredictions);
    return {
      rank: index + 1,
      userId: row.userId,
      username: String(row.username),
      totalPoints: Number(row.totalPoints),
      correctPredictions: correct,
      totalPredictions: scored,
      accuracy: scored > 0 ? Math.round((correct / scored) * 1000) / 10 : 0,
    };
  });
}

export async function getUserPredictionSummary(matchId: string, userId: string) {
  const rows = await db
    .select({
      totalPoints: pointsSum,
      correctPredictions: correctSum,
      totalPredictions: scoredSum,
      pending: sql<number>`coalesce(sum(case when ${predictions.status} = 'pending' then 1 else 0 end), 0)::int`,
    })
    .from(predictions)
    .where(and(eq(predictions.matchId, matchId), eq(predictions.userId, userId)))
    .groupBy(predictions.userId);
  const row = rows[0];
  const scored = Number(row?.totalPredictions ?? 0);
  const correct = Number(row?.correctPredictions ?? 0);
  return {
    totalPoints: Number(row?.totalPoints ?? 0),
    correctPredictions: correct,
    totalPredictions: scored,
    pendingPredictions: Number(row?.pending ?? 0),
    accuracy: scored > 0 ? Math.round((correct / scored) * 1000) / 10 : 0,
  };
}

export async function getUserPredictions(matchId: string, userId: string, limit = 30): Promise<PredictionDTO[]> {
  const rows = await db
    .select()
    .from(predictions)
    .where(and(eq(predictions.matchId, matchId), eq(predictions.userId, userId)))
    .orderBy(desc(predictions.over))
    .limit(limit);
  return rows.map(mapPrediction);
}
