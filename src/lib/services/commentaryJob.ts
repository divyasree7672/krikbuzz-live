import { eq } from "drizzle-orm";

import { db } from "@/db";
import { balls, commentary } from "@/db/schema";
import { generateAiCommentary } from "@/lib/ai/commentary";
import { aiAvailable } from "@/lib/ai/provider";
import { publish } from "@/lib/realtime/bus";
import { mapBall, type BallRow } from "@/lib/services/matchState";

/**
 * Background AI commentary worker.
 *
 * The ball is persisted and broadcast immediately with a deterministic
 * fallback line. This queue then asks the model for a nicer line and, when it
 * arrives, updates the row, writes an audit entry into `commentary` and
 * broadcasts a `commentary` event. A slow or failing provider can therefore
 * never delay the live scoreboard.
 */

type Job = () => Promise<void>;

const queue: Job[] = [];
const MAX_QUEUE = 60;
const CONCURRENCY = 2;
let active = 0;

function drain(): void {
  while (active < CONCURRENCY && queue.length > 0) {
    const job = queue.shift();
    if (!job) break;
    active += 1;
    void job()
      .catch((error) => console.warn("[krikbuzz:commentary] job failed:", error instanceof Error ? error.message : error))
      .finally(() => {
        active -= 1;
        drain();
      });
  }
}

export function queueAiCommentary(
  matchId: string,
  ballRow: BallRow,
  context: { battingTeam: string; bowlingTeam: string; runs: number; wickets: number; overs: string; runRate: number },
): void {
  if (!aiAvailable()) return; // no key configured → the stored fallback line is final
  if (queue.length >= MAX_QUEUE) return; // shed load rather than lag the simulator
  queue.push(async () => {
    const ball = mapBall(ballRow);
    const generated = await generateAiCommentary(ball, context);
    if (generated.source === "fallback") return; // keep the line we already stored

    await db
      .update(balls)
      .set({ commentary: generated.text, commentarySource: "ai" })
      .where(eq(balls.id, ballRow.id));
    await db
      .insert(commentary)
      .values({ ballId: ballRow.id, matchId, seq: ballRow.seq, text: generated.text, source: "ai" })
      .onConflictDoNothing();

    publish(matchId, {
      type: "commentary",
      seq: ballRow.seq,
      matchId,
      commentary: generated.text,
      source: "ai",
    });
  });
  drain();
}

export function commentaryQueueDepth(): number {
  return queue.length;
}
