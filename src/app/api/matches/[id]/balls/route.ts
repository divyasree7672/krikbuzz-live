import { and, asc, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { balls } from "@/db/schema";
import { handleRouteError, positiveInt } from "@/lib/http";
import { getSharedMatchState } from "@/lib/services/stateCache";
import { mapBall } from "@/lib/services/matchState";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/matches/:id/balls?since=<seq>&limit=<n>
 * Contract: `{ "balls": [...] }` — every delivery with seq > since, ascending.
 * This is exactly what a reconnecting client uses to backfill missed balls.
 */
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const since = positiveInt(url.searchParams.get("since"), 0);
    const limit = Math.min(Math.max(positiveInt(url.searchParams.get("limit"), 2000), 1), 5000);

    const rows = await db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, id), gt(balls.seq, since)))
      .orderBy(asc(balls.seq))
      .limit(limit);

    return Response.json(
      {
        balls: rows.map(mapBall),
        matchId: id,
        since,
        lastSeq: rows.length > 0 ? rows[rows.length - 1].seq : since,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
