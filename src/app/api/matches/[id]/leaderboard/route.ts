import { getAuthContext } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { getLeaderboard, getUserPredictionSummary } from "@/lib/services/predictions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** GET /api/matches/:id/leaderboard — rank, username, points, correct, accuracy. */
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 50) || 50, 100);
    const leaderboard = await getLeaderboard(id, limit);
    const { user } = await getAuthContext(request);
    const you = user
      ? {
          ...(await getUserPredictionSummary(id, user.id)),
          username: user.username,
          userId: user.id,
          rank: leaderboard.find((row) => row.userId === user.id)?.rank ?? null,
        }
      : null;
    return Response.json(
      { leaderboard, you, matchId: id, totalFans: leaderboard.length },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
