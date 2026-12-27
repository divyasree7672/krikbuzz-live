import { desc, eq, and } from "drizzle-orm";

import { db } from "@/db";
import { chatMessages, users } from "@/db/schema";
import { config } from "@/lib/config";
import { moderateMessage, type ModerationVerdict } from "@/lib/ai/moderation";
import { publish } from "@/lib/realtime/bus";
import { SlidingWindowRateLimiter } from "@/lib/validation";
import type { ChatMessageDTO } from "@/lib/types";

/** 5 messages / 10 seconds per fan, enforced server-side. */
export const chatLimiter = new SlidingWindowRateLimiter(config.chat.maxMessages, config.chat.windowMs);

export function mapChatMessage(row: typeof chatMessages.$inferSelect): ChatMessageDTO {
  return {
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    username: row.username,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getRecentChat(matchId: string, limit = 60): Promise<ChatMessageDTO[]> {
  const rows = await db
    .select({
      id: chatMessages.id,
      matchId: chatMessages.matchId,
      userId: chatMessages.userId,
      username: chatMessages.username,
      text: chatMessages.text,
      createdAt: chatMessages.createdAt,
      avatarColor: users.avatarColor,
    })
    .from(chatMessages)
    .leftJoin(users, eq(users.id, chatMessages.userId))
    .where(and(eq(chatMessages.matchId, matchId), eq(chatMessages.status, "published")))
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);

  return rows.reverse().map((row) => ({
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    username: row.username,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
    avatarColor: row.avatarColor ?? undefined,
  }));
}

export type PostChatResult =
  | { ok: true; message: ChatMessageDTO; moderation: ModerationVerdict }
  | { ok: false; status: 422 | 429; error: string; moderation?: ModerationVerdict; retryAfterMs?: number };

export async function postChatMessage(
  matchId: string,
  author: { id: string; username: string },
  text: string,
): Promise<PostChatResult> {
  const trimmed = text.trim().slice(0, config.chat.maxLength);
  if (trimmed.length === 0) {
    return { ok: false, status: 422, error: "Message cannot be empty" };
  }

  const limit = chatLimiter.check(`${matchId}:${author.id}`);
  if (!limit.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Slow down! You can send ${config.chat.maxMessages} messages every ${Math.round(
        config.chat.windowMs / 1000,
      )} seconds.`,
      retryAfterMs: limit.retryAfterMs,
    };
  }

  // AI moderation happens *before* anything is stored or broadcast.
  const verdict = await moderateMessage(trimmed);
  if (!verdict.approved) {
    await db
      .insert(chatMessages)
      .values({
        matchId,
        userId: author.id,
        username: author.username,
        text: trimmed,
        status: "blocked",
        moderation: "blocked",
        moderationReason: `${verdict.category}: ${verdict.reason}`,
      })
      .onConflictDoNothing();
    return {
      ok: false,
      status: 422,
      error: `Message blocked by moderation (${verdict.category}). ${verdict.reason}`,
      moderation: verdict,
    };
  }

  const [row] = await db
    .insert(chatMessages)
    .values({ matchId, userId: author.id, username: author.username, text: trimmed, status: "published", moderation: "approved" })
    .returning();

  const message = mapChatMessage(row);
  publish(matchId, { type: "chat", matchId, message });
  return { ok: true, message, moderation: verdict };
}
