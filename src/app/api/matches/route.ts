import { asc, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { matches } from "@/db/schema";
import { handleRouteError } from "@/lib/http";
import { mapMatch } from "@/lib/services/matchState";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const rows = await db.select().from(matches).orderBy(asc(matches.status), desc(matches.startsAt));
    const all = rows.map(mapMatch);
    return Response.json(
      {
        matches: all,
        live: all.filter((m) => m.status === "live"),
        upcoming: all.filter((m) => m.status === "upcoming").sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
        recent: all.filter((m) => m.status === "completed"),
        featured: all.find((m) => m.featured && m.status === "live") ?? all.find((m) => m.status === "live") ?? null,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
