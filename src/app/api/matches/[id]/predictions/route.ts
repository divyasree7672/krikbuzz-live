import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { balls, innings, matches, predictions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { handleRouteError, readJson } from "@/lib/http";
import { currentOverNumber } from "@/lib/cricket/engine";
import { getUserPredictions, mapPrediction } from "@/lib/services/predictions";
import { predictionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** GET /api/matches/:id/predictions — the signed-in fan's prediction history. */
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireUser(request);
    const mine = await getUserPredictions(id, user.id, 40);
    return Response.json({ predictions: mine, matchId: id });
  } catch (error) {
    return handleRouteError(error);
  }
}

/**
 * POST /api/matches/:id/predictions  { innings, over, bucket }
 *
 * Server-side enforcement (never trusts the client):
 *  - the over must not have started (a single recorded ball locks it)
 *  - only the next over may be predicted
 *  - one prediction per user per over, backed by a UNIQUE constraint
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireUser(request);
    const parsed = predictionSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid prediction payload", status: 400 },
        { status: 400 },
      );
    }
    const { innings: inningsNumber, over, bucket } = parsed.data;

    const matchRows = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
    const match = matchRows[0];
    if (!match) return Response.json({ error: "Match not found", status: 404 }, { status: 404 });
    if (match.status !== "live") {
      return Response.json({ error: "Predictions are only open for live matches", status: 409 }, { status: 409 });
    }
    if (inningsNumber !== match.currentInnings) {
      return Response.json(
        { error: `Predictions are open for innings ${match.currentInnings} only`, status: 409 },
        { status: 409 },
      );
    }

    const inningsRows = await db
      .select()
      .from(innings)
      .where(and(eq(innings.matchId, id), eq(innings.inningsNumber, inningsNumber)))
      .limit(1);
    const currentInnings = inningsRows[0];
    if (!currentInnings || currentInnings.closed) {
      return Response.json({ error: "This innings is closed, predictions are locked", status: 409 }, { status: 409 });
    }

    const overInProgress = currentOverNumber(currentInnings.legalBalls);
    if (over < overInProgress) {
      return Response.json({ error: `Over ${over} is already in the past`, status: 409 }, { status: 409 });
    }
    if (over > overInProgress + 1) {
      return Response.json(
        { error: `You can only predict the next over (over ${overInProgress} or ${overInProgress + 1})`, status: 422 },
        { status: 422 },
      );
    }

    // Hard lock: has the over started?
    const startedRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(balls)
      .where(and(eq(balls.matchId, id), eq(balls.innings, inningsNumber), eq(balls.over, over)));
    const started = Number(startedRows[0]?.count ?? 0) > 0;
    if (started) {
      return Response.json(
        { error: `Over ${over} has already started — predictions are locked`, status: 409, locked: true },
        { status: 409 },
      );
    }

    const duplicate = await db
      .select()
      .from(predictions)
      .where(
        and(
          eq(predictions.matchId, id),
          eq(predictions.userId, user.id),
          eq(predictions.innings, inningsNumber),
          eq(predictions.over, over),
        ),
      )
      .limit(1);
    if (duplicate.length > 0) {
      return Response.json(
        { error: "You have already predicted this over", status: 409, prediction: mapPrediction(duplicate[0]) },
        { status: 409 },
      );
    }

    try {
      const [row] = await db
        .insert(predictions)
        .values({ matchId: id, userId: user.id, username: user.username, innings: inningsNumber, over, bucket })
        .returning();
      return Response.json({ prediction: mapPrediction(row), status: "pending", points: 0 }, { status: 201 });
    } catch (error) {
      // unique index race: another request from the same user landed first
      if (typeof error === "object" && error !== null && (error as { code?: string }).code === "23505") {
        return Response.json({ error: "You have already predicted this over", status: 409 }, { status: 409 });
      }
      throw error;
    }
  } catch (error) {
    return handleRouteError(error);
  }
}
