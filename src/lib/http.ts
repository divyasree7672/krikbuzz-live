import { HttpError } from "@/lib/auth";

export function json<T>(body: T, status = 200, headers?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });
}

export function ok<T>(body: T): Response {
  return json(body, 200);
}

export function created<T>(body: T): Response {
  return json(body, 201);
}

export function fail(status: number, message: string, extra?: Record<string, unknown>): Response {
  return json({ error: message, status, ...(extra ?? {}) }, status);
}

/** Uniform error handling for every route handler. */
export function handleRouteError(error: unknown): Response {
  if (error instanceof HttpError) {
    return json({ error: error.message, status: error.status, details: error.details ?? null }, error.status);
  }
  if (error instanceof SyntaxError) {
    return json({ error: "Invalid JSON body", status: 400 }, 400);
  }
  const message = error instanceof Error ? error.message : "Unexpected server error";
  // Unique-violation from Postgres (duplicate prediction / duplicate user)
  if (typeof error === "object" && error !== null && (error as { code?: string }).code === "23505") {
    return json({ error: "Duplicate request rejected by a database constraint", status: 409 }, 409);
  }
  console.error("[krikbuzz] route error:", message);
  return json({ error: "Internal server error", status: 500 }, 500);
}

export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) return {};
  return JSON.parse(text);
}

export function positiveInt(value: string | null, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
