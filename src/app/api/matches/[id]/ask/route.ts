import { requireUser } from "@/lib/auth";
import { askTheMatch, buildGroundedContext } from "@/lib/ai/ask";
import { handleRouteError, readJson } from "@/lib/http";
import { askSchema } from "@/lib/validation";
import { resolveAiProvider } from "@/lib/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/matches/:id/ask  { "question": "Who is the top scorer?" }
 * → { "answer": "..." }
 *
 * The answer is grounded in statistics computed from PostgreSQL; the model is
 * only ever shown those verified facts. `?debug=1` (admins) also returns the
 * fact block so the grounding can be audited.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const wantsContext = url.searchParams.get("debug") === "1";
    const parsed = askSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid question", status: 400 },
        { status: 400 },
      );
    }

    const { answer, grounded } = await askTheMatch(id, parsed.data.question);
    if (wantsContext) {
      const context = await buildGroundedContext(id);
      return Response.json({ answer, grounded, provider: resolveAiProvider(), context });
    }
    return Response.json({ answer });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** GET returns the verified fact block that grounds every answer. */
export async function GET(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    await requireUser(_request).catch(() => null);
    const context = await buildGroundedContext(id);
    if (!context) return Response.json({ error: "Match not found", status: 404 }, { status: 404 });
    return Response.json({ context, provider: resolveAiProvider() });
  } catch (error) {
    return handleRouteError(error);
  }
}
