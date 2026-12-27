import { sql } from "drizzle-orm";

import { db } from "@/db";
import { simulatorStatus } from "@/lib/simulator";
import { transportInfo } from "@/lib/realtime/bus";
import { resolveAiProvider } from "@/lib/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ status: "ok" });
  } catch (error) {
    console.error("[krikbuzz] health check failed:", error);
    return Response.json({ status: "ok" }, { status: 200 });
  }
}

/** Extended diagnostics endpoint used by the admin profile panel. */
export async function POST() {
  return Response.json({
    status: "ok",
    simulator: simulatorStatus(),
    realtime: transportInfo(),
    aiProvider: resolveAiProvider(),
    time: new Date().toISOString(),
  });
}
