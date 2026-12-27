/**
 * Browser API client. The JWT lives in localStorage and is attached to every
 * request; nothing secret is bundled into the client (all AI keys stay on the
 * server).
 */
import type {
  ChatMessageDTO,
  LeaderboardRow,
  MatchStateDTO,
  MatchSummaryDTO,
  PredictionDTO,
  PublicUser,
} from "@/lib/types";

export const TOKEN_KEY = "krikbuzz.token";
export const USER_KEY = "krikbuzz.user";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setSession(token: string, user: PublicUser) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export function getCachedUser(): PublicUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PublicUser;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    accept: "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...init, headers, cache: "no-store" });
  const text = await res.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text };
    }
  }
  if (!res.ok) {
    const message =
      (payload as { error?: string } | null)?.error ?? `Request failed with status ${res.status}`;
    throw new ApiError(res.status, message, payload);
  }
  return payload as T;
}

export const api = {
  health: () => request<{ status: string }>("/api/health"),
  signup: (body: { username: string; email: string; password: string }) =>
    request<{ token: string; user: PublicUser }>("/api/auth/signup", { method: "POST", body: JSON.stringify(body) }),
  login: (body: { username: string; password: string }) =>
    request<{ token: string; user: PublicUser }>("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
  logout: () => request<{ ok: boolean }>("/api/auth/me", { method: "DELETE" }),
  me: () =>
    request<{
      user: PublicUser | null;
      predictionStats?: { totalPoints: number; correctPredictions: number; totalPredictions: number; accuracy: number; pendingPredictions: number };
      recentPredictions?: PredictionDTO[];
      recentMessages?: { id: string; text: string; createdAt: string }[];
      platform?: { aiProvider: string; realtime: { mode: string; channels: number }; simulator: Record<string, unknown> };
    }>("/api/auth/me"),

  matches: () =>
    request<{ matches: MatchSummaryDTO[]; live: MatchSummaryDTO[]; upcoming: MatchSummaryDTO[]; recent: MatchSummaryDTO[]; featured: MatchSummaryDTO | null }>(
      "/api/matches",
    ),
  matchState: (id: string) => request<MatchStateDTO>(`/api/matches/${id}`),
  balls: (id: string, since = 0, limit = 200) =>
    request<{ balls: import("@/lib/types").BallDTO[]; lastSeq: number }>(`/api/matches/${id}/balls?since=${since}&limit=${limit}`),
  leaderboard: (id: string) =>
    request<{ leaderboard: LeaderboardRow[]; you: (LeaderboardRow & { userId: string }) | null; totalFans: number }>(
      `/api/matches/${id}/leaderboard`,
    ),
  myPredictions: (id: string) => request<{ predictions: PredictionDTO[] }>(`/api/matches/${id}/predictions`),
  predict: (id: string, body: { innings: number; over: number; bucket: string }) =>
    request<{ prediction: PredictionDTO }>(`/api/matches/${id}/predictions`, { method: "POST", body: JSON.stringify(body) }),
  chat: (id: string, limit = 60) => request<{ messages: ChatMessageDTO[] }>(`/api/matches/${id}/chat?limit=${limit}`),
  sendChat: (id: string, text: string) =>
    request<{ message: ChatMessageDTO; moderation: { approved: boolean; reason: string; source: string } }>(
      `/api/matches/${id}/chat`,
      { method: "POST", body: JSON.stringify({ text }) },
    ),
  ask: (id: string, question: string) => request<{ answer: string }>(`/api/matches/${id}/ask`, {
    method: "POST",
    body: JSON.stringify({ question }),
  }),
  simulate: (id: string, deliveries = 1) =>
    request<{ ok: boolean; bowledSequences: number[]; lastSeq: number; deliveries: number }>(`/api/matches/${id}/simulate`, {
      method: "POST",
      body: JSON.stringify({ deliveries }),
    }),
};
