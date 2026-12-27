import { and, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { chatMessages } from "@/db/schema";
import { getAuthContext, requireUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";
import { getUserPredictionSummary, getUserPredictions } from "@/lib/services/predictions";
import { simulatorStatus } from "@/lib/simulator";
import { transportInfo } from "@/lib/realtime/bus";
import { resolveAiProvider } from "@/lib/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { user } = await getAuthContext(request);
    if (!user) return Response.json({ user: null }, { status: 200 });

    const stats = await getUserPredictionSummary(DEMO_MATCH_ID, user.id);
    const recent = await getUserPredictions(DEMO_MATCH_ID, user.id, 10);
    const messages = await db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.userId, user.id), eq(chatMessages.status, "published")))
      .orderBy(desc(chatMessages.createdAt))
      .limit(5);

    return Response.json({
      user,
      predictionStats: stats,
      recentPredictions: recent,
      recentMessages: messages.map((m) => ({ id: m.id, text: m.text, createdAt: m.createdAt.toISOString() })),
      platform: { aiProvider: resolveAiProvider(), realtime: transportInfo(), simulator: simulatorStatus() },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** Logout is stateless (JWT); this endpoint exists so the client can verify the session is gone. */
export async function DELETE(request: Request) {
  try {
    const user = await requireUser(request);
    return Response.json({ ok: true, loggedOut: user.username });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    return Response.json({ token: null, user });
  } catch (error) {
    return handleRouteError(error);
  }
}
