import { handleRouteError } from "@/lib/http";
import { getSharedMatchState } from "@/lib/services/stateCache";
import { simulatorStatus } from "@/lib/simulator";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** GET /api/matches/:id — full live scoreboard snapshot. */
export async function GET(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const state = await getSharedMatchState(id, 250);
    if (!state) return Response.json({ error: "Match not found", status: 404 }, { status: 404 });
    return Response.json(
      { ...state, simulator: simulatorStatus() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
