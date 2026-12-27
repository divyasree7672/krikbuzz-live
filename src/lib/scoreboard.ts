import { ballChip } from "@/lib/cricket/format";
import type { StreamSnapshot } from "@/lib/realtime-client";
import type { BallDTO, MatchStateDTO } from "@/lib/types";

/**
 * Merges the REST scoreboard snapshot with the balls that already arrived on
 * the realtime stream, so the UI never lags behind the live feed (and never
 * shows a stale ball twice).
 */
export function mergeScoreboard(state: MatchStateDTO | null | undefined, stream: StreamSnapshot) {
  const applyCommentary = (ball: BallDTO): BallDTO => {
    const upgraded = stream.commentary[ball.seq];
    const streamed = stream.balls.find((b) => b.seq === ball.seq);
    if (upgraded) return { ...ball, ...(streamed ?? {}), commentary: upgraded, commentarySource: "ai" };
    return streamed ? { ...ball, ...streamed } : ball;
  };

  const stateSeq = state?.lastSeq ?? 0;
  const streamAhead = stream.lastSeq > stateSeq;

  const allBalls: BallDTO[] = streamAhead
    ? stream.balls.slice(-40).map(applyCommentary)
    : [...(state?.lastBalls ?? []), ...stream.balls.filter((b) => b.seq > stateSeq)].map(applyCommentary);

  const lastBalls = allBalls.slice(-6);
  const currentOver = state?.currentOver?.length && !streamAhead ? state.currentOver.map(applyCommentary) : allBalls.filter((b) => b.over === (allBalls[allBalls.length - 1]?.over ?? 0)).slice(-8);

  return {
    state,
    lastBalls,
    currentOver,
    commentary: (state?.recentCommentary ?? []).map(applyCommentary),
    streamAhead,
    lastSeq: Math.max(stateSeq, stream.lastSeq),
  };
}

export { ballChip };
