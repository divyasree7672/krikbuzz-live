import { requireUser } from "@/lib/auth";
import { handleRouteError, readJson } from "@/lib/http";
import { getRecentChat, postChatMessage } from "@/lib/services/chat";
import { chatSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** GET /api/matches/:id/chat — recent published messages. */
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 60) || 60, 200);
    const messages = await getRecentChat(id, limit);
    return Response.json({ messages, matchId: id }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return handleRouteError(error);
  }
}

/**
 * POST /api/matches/:id/chat  { "text": "What a great six!" }
 * 201 → published & broadcast · 422 → blocked by AI moderation · 429 → rate limited
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireUser(request);
    const parsed = chatSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid message", status: 400 },
        { status: 400 },
      );
    }

    const result = await postChatMessage(id, { id: user.id, username: user.username }, parsed.data.text);
    if (!result.ok) {
      return Response.json(
        {
          error: result.error,
          status: result.status,
          moderation: result.moderation ?? null,
          retryAfterMs: result.retryAfterMs ?? null,
        },
        { status: result.status },
      );
    }
    return Response.json(
      { message: result.message, moderation: result.moderation },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
