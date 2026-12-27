import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { config } from "@/lib/config";
import type { PublicUser, Role } from "@/lib/types";

export type JwtPayload = { sub: string; username: string; role: Role };

const AVATAR_COLORS = ["#22c55e", "#38bdf8", "#f59e0b", "#a78bfa", "#f472b6", "#34d399", "#60a5fa"];

/**
 * Password hashing uses Node's built-in scrypt (memory-hard, salted, constant
 * time compare). It provides the same guarantees as bcrypt for this workload
 * without a native dependency that would break serverless deploys.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password.normalize("NFKC"), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, salt, hash] = stored.split("$");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const derived = crypto.scryptSync(password.normalize("NFKC"), salt, 64).toString("hex");
    const a = Buffer.from(derived, "hex");
    const b = Buffer.from(hash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function signToken(user: { id: string; username: string; role: string }): string {
  return jwt.sign({ sub: user.id, username: user.username, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload & JwtPayload;
    if (!decoded?.sub) return null;
    return { sub: decoded.sub, username: decoded.username ?? "", role: (decoded.role as Role) ?? "fan" };
  } catch {
    return null;
  }
}

export function toPublicUser(user: typeof users.$inferSelect): PublicUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role as Role,
    avatarColor: user.avatarColor,
    createdAt: user.createdAt.toISOString(),
  };
}

export function pickAvatarColor(seed: string): string {
  const index = Math.abs([...seed].reduce((acc, char) => acc + char.charCodeAt(0), 0)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
}

/** Extracts the bearer token (header first, `?token=` fallback for EventSource). */
export function extractToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  try {
    const url = new URL(request.url);
    const token = url.searchParams.get("token");
    return token ? token : null;
  } catch {
    return null;
  }
}

export type AuthContext = { user: PublicUser; token: JwtPayload } | { user: null; token: null };

export async function getAuthContext(request: Request): Promise<AuthContext> {
  const token = extractToken(request);
  if (!token) return { user: null, token: null };
  const payload = verifyToken(token);
  if (!payload) return { user: null, token: null };
  const rows = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
  const user = rows[0];
  if (!user) return { user: null, token: null };
  return { user: toPublicUser(user), token: payload };
}

export class HttpError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function requireUser(request: Request): Promise<PublicUser> {
  const { user } = await getAuthContext(request);
  if (!user) throw new HttpError(401, "Authentication required");
  return user;
}

export async function requireAdmin(request: Request): Promise<PublicUser> {
  const user = await requireUser(request);
  if (user.role !== "admin") throw new HttpError(403, "Admin role required");
  return user;
}
