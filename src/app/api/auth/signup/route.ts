import { eq } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, pickAvatarColor, signToken, toPublicUser } from "@/lib/auth";
import { created, handleRouteError, readJson } from "@/lib/http";
import { signupSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const parsed = signupSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload", status: 400 }, { status: 400 });
    }
    const { username, email, password } = parsed.data;

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.username, username.toLowerCase()))
      .limit(1);
    if (existing.length > 0) {
      return Response.json({ error: "Username is already taken", status: 409 }, { status: 409 });
    }
    const existingEmail = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
    if (existingEmail.length > 0) {
      return Response.json({ error: "Email is already registered", status: 409 }, { status: 409 });
    }

    const [user] = await db
      .insert(users)
      .values({
        username: username.toLowerCase(),
        email: email.toLowerCase(),
        passwordHash: hashPassword(password),
        // Signups are always fans; admins are provisioned (see README) so that
        // role escalation cannot happen through the public API.
        role: "fan",
        avatarColor: pickAvatarColor(username),
      })
      .returning();

    return created({ token: signToken(user), user: toPublicUser(user) });
  } catch (error) {
    return handleRouteError(error);
  }
}
