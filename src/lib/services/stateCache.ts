import { getMatchState } from "@/lib/services/matchState";
import type { MatchStateDTO } from "@/lib/types";

/**
 * Tiny memo so that a single simulator tick produces at most one state
 * computation, no matter how many SSE subscribers or REST callers ask for it.
 * Keeps the DB load flat while fans reconnect en masse.
 */
const cache = new Map<string, { at: number; promise: Promise<MatchStateDTO | null> }>();

export function getSharedMatchState(matchId: string, maxAgeMs = 400): Promise<MatchStateDTO | null> {
  const hit = cache.get(matchId);
  const now = Date.now();
  if (hit && now - hit.at < maxAgeMs) return hit.promise;
  const promise = getMatchState(matchId).catch((error) => {
    console.error("[krikbuzz:state] computation failed:", error);
    cache.delete(matchId);
    return null;
  });
  cache.set(matchId, { at: now, promise });
  return promise;
}

export function invalidateMatchState(matchId: string): void {
  cache.delete(matchId);
}
