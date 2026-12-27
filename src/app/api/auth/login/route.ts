import { eq, or } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { signToken, toPublicUser, verifyPassword } from "@/lib/auth";
import { handleRouteError, readJson } from "@/lib/http";
import { loginSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload", status: 400 }, { status: 400 });
    }
    const identifier = parsed.data.username.toLowerCase().trim();
    const rows = await db
      .select()
      .from(users)
      .where(or(eq(users.username, identifier), eq(users.email, identifier)))
      .limit(1);
    const user = rows[0];
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return Response.json({ error: "Invalid username or password", status: 401 }, { status: 401 });
    }
    return Response.json(
      { token: signToken(user), user: toPublicUser(user) },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
