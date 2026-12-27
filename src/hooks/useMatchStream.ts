"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { getMatchStream, type StreamSnapshot } from "@/lib/realtime-client";
import type { MatchStateDTO } from "@/lib/types";

/** Subscribes to the live ball stream for a match (single shared connection). */
export function useMatchStream(matchId: string): StreamSnapshot {
  const stream = getMatchStream(matchId);
  return useSyncExternalStore(stream.subscribe, stream.getSnapshot, stream.getSnapshot);
}

/**
 * Live scoreboard state. Refetches whenever a new ball arrives (the query key
 * contains `lastSeq`), so the UI is always in sync with the stream while the
 * server keeps serving a memoised snapshot.
 */
export function useMatchState(matchId: string, lastSeq?: number) {
  const query = useQuery({
    queryKey: ["match-state", matchId, lastSeq ?? 0],
    queryFn: () => api.matchState(matchId),
    staleTime: 1500,
    // Safety net: even if the stream is blocked by a proxy the scoreboard keeps moving.
    refetchInterval: 6000,
    refetchOnWindowFocus: true,
    retry: 2,
  });
  return query;
}

/** Keeps every cached query fresh when the stream reports a new ball. */
export function useStreamInvalidation(matchId: string, lastSeq: number) {
  const client = useQueryClient();
  useEffect(() => {
    if (!lastSeq) return;
    void client.invalidateQueries({ queryKey: ["leaderboard", matchId] });
  }, [client, matchId, lastSeq]);
}

export function useMatches() {
  return useQuery({ queryKey: ["matches"], queryFn: () => api.matches(), staleTime: 15000, refetchInterval: 30000 });
}

export function useLeaderboard(matchId: string) {
  return useQuery({
    queryKey: ["leaderboard", matchId],
    queryFn: () => api.leaderboard(matchId),
    staleTime: 4000,
    refetchInterval: 15000,
  });
}

export function useChat(matchId: string) {
  return useQuery({ queryKey: ["chat", matchId], queryFn: () => api.chat(matchId, 80), staleTime: 3000 });
}

export function useMyPredictions(matchId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["my-predictions", matchId],
    queryFn: () => api.myPredictions(matchId),
    enabled,
    staleTime: 5000,
  });
}

export function useMe(enabled: boolean) {
  return useQuery({ queryKey: ["me"], queryFn: () => api.me(), enabled, staleTime: 20000 });
}

export type { MatchStateDTO };
