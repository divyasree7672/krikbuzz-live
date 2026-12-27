import { requireAdmin } from "@/lib/auth";
import { handleRouteError, readJson } from "@/lib/http";
import { bowlOneDelivery, simulatorStatus, startSimulator, stopSimulator } from "@/lib/simulator";
import { simulateSchema } from "@/lib/validation";
import { getSharedMatchState, invalidateMatchState } from "@/lib/services/stateCache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/matches/:id/simulate — ADMIN ONLY (role checked on the server).
 * Body (optional): { "deliveries": 1..60, "reset": boolean }
 * A fan token gets 403, an anonymous request 401.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    await requireAdmin(request);

    const body = simulateSchema.safeParse(await readJson(request));
    const deliveries = body.success ? (body.data.deliveries ?? 1) : 1;
    const action = body.success ? body.data : {};

    if (action.reset) stopSimulator();
    startSimulator();

    const bowled: number[] = [];
    for (let i = 0; i < deliveries; i += 1) {
      const result = await bowlOneDelivery(id);
      if (result) bowled.push(result.seq);
    }
    invalidateMatchState(id);
    const state = await getSharedMatchState(id, 0);

    return Response.json({
      ok: true,
      matchId: id,
      bowledSequences: bowled,
      deliveries: bowled.length,
      lastSeq: bowled[bowled.length - 1] ?? state?.lastSeq ?? 0,
      simulator: simulatorStatus(),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** GET exposes simulator diagnostics to admins (used by the Profile page). */
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    await requireAdmin(request);
    const state = await getSharedMatchState(id, 1000);
    return Response.json({ simulator: simulatorStatus(), matchId: id, lastSeq: state?.lastSeq ?? 0 });
  } catch (error) {
    return handleRouteError(error);
  }
}
