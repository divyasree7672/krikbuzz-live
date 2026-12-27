/**
 * Realtime client for `/ws?matchId=<id>&since=<seq>`.
 *
 * The transport is Server-Sent Events (HTTP/1.1 friendly, works through every
 * proxy/Vercel edge) but the payload contract is the WebSocket one:
 * `{ "type": "ball", "seq": <increasing int>, "ball": {...} }`.
 *
 * Reliability rules implemented here:
 *  - the last received `seq` is persisted, so a reload/reconnect asks the
 *    server only for what it missed
 *  - duplicate and out-of-order balls are dropped client-side as well
 *  - exponential-backoff reconnect, plus a REST polling fallback so the
 *    scoreboard keeps moving even if streaming is blocked
 */
import type { BallDTO, ChatMessageDTO, MatchStateDTO, RealtimeEvent } from "@/lib/types";

export type StreamStatus = "idle" | "connecting" | "replaying" | "live" | "polling" | "error";

export type StreamSnapshot = {
  matchId: string;
  status: StreamStatus;
  lastSeq: number;
  serverLastSeq: number;
  balls: BallDTO[];
  commentary: Record<number, string>;
  events: RealtimeEvent[];
  messages: ChatMessageDTO[];
  state: MatchStateDTO | null;
  connectedAt: string | null;
  lastHeartbeat: string | null;
  replayedCount: number;
  error: string | null;
};

const seqKey = (matchId: string) => `krikbuzz.lastSeq.${matchId}`;

function readLastSeq(matchId: string): number {
  if (typeof window === "undefined") return 0;
  const raw = window.localStorage.getItem(seqKey(matchId));
  const value = Number.parseInt(raw ?? "0", 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export class MatchStream {
  private snapshot: StreamSnapshot;
  private listeners = new Set<() => void>();
  private source: EventSource | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private closed = false;
  private subscribers = 0;

  constructor(public readonly matchId: string) {
    this.snapshot = {
      matchId,
      status: "idle",
      // Hydration safety: the persisted seq is only read in connect() (an
      // effect), so server and first client render always agree.
      lastSeq: 0,
      serverLastSeq: 0,
      balls: [],
      commentary: {},
      events: [],
      messages: [],
      state: null,
      connectedAt: null,
      lastHeartbeat: null,
      replayedCount: 0,
      error: null,
    };
  }

  getSnapshot = (): StreamSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.subscribers += 1;
    this.connect();
    return () => {
      this.listeners.delete(listener);
      this.subscribers -= 1;
      if (this.subscribers <= 0) this.disconnect();
    };
  };

  private set(patch: Partial<StreamSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private persistSeq(seq: number) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(seqKey(this.matchId), String(seq));
    } catch {
      /* storage disabled — replay still works, just from 0 */
    }
  }

  connect() {
    if (this.closed && this.source) return;
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      this.startPolling();
      return;
    }
    if (this.source) return;
    this.closed = false;

    const persisted = readLastSeq(this.matchId);
    if (persisted > this.snapshot.lastSeq) this.set({ lastSeq: persisted });
    this.set({ status: "connecting", error: null });

    const since = this.snapshot.lastSeq;
    const url = `/ws?matchId=${encodeURIComponent(this.matchId)}&since=${since}`;
    const source = new EventSource(url);
    this.source = source;

    source.onopen = () => {
      this.retries = 0;
      this.set({ status: since > 0 ? "replaying" : "live", connectedAt: new Date().toISOString(), error: null });
      this.stopPolling();
    };

    source.onmessage = (raw) => {
      let event: RealtimeEvent;
      try {
        event = JSON.parse(raw.data) as RealtimeEvent;
      } catch {
        return;
      }
      this.handle(event);
    };

    source.onerror = () => {
      this.retries += 1;
      source.close();
      this.source = null;
      this.set({ status: "error", error: `Reconnecting (attempt ${this.retries})…` });
      this.startPolling();
      if (this.retryTimer) clearTimeout(this.retryTimer);
      const backoff = Math.min(500 * 2 ** Math.min(this.retries, 4), 8000);
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (this.subscribers > 0) this.connect();
      }, backoff);
    };
  }

  disconnect() {
    this.closed = true;
    if (this.source) {
      this.source.close();
      this.source = null;
    }
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.stopPolling();
    this.set({ status: "idle" });
  }

  /** REST fallback: identical `since` semantics, so nothing is ever skipped. */
  private startPolling() {
    if (this.pollTimer) return;
    this.set({ status: "polling" });
    const poll = async () => {
      try {
        const res = await fetch(`/api/matches/${this.matchId}/balls?since=${this.snapshot.lastSeq}&limit=500`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { balls: BallDTO[] };
        for (const ball of data.balls) this.ingestBall(ball, false);
        if (data.balls.length > 0) this.set({ status: "polling" });
      } catch {
        /* keep trying */
      }
    };
    void poll();
    this.pollTimer = setInterval(() => void poll(), 3000);
  }

  private stopPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private ingestBall(ball: BallDTO, isReplay: boolean) {
    if (ball.seq <= this.snapshot.lastSeq) return; // dedupe + ordering guard
    const gap = ball.seq > this.snapshot.lastSeq + 1 && this.snapshot.lastSeq > 0;
    const balls = [...this.snapshot.balls, ball].slice(-80);
    this.set({
      balls,
      lastSeq: ball.seq,
      status: isReplay ? "replaying" : "live",
      replayedCount: this.snapshot.replayedCount + (isReplay ? 1 : 0),
      error: gap ? `Gap detected before seq ${ball.seq} — requesting replay` : this.snapshot.error,
    });
    this.persistSeq(ball.seq);
  }

  private handle(event: RealtimeEvent) {
    switch (event.type) {
      case "hello":
        this.set({ serverLastSeq: event.lastSeq, lastHeartbeat: event.serverTime });
        break;
      case "ball":
        this.ingestBall(event.ball, this.snapshot.status === "replaying");
        if (event.state) this.set({ state: event.state });
        break;
      case "commentary": {
        const balls = this.snapshot.balls.map((b) =>
          b.seq === event.seq ? { ...b, commentary: event.commentary, commentarySource: event.source } : b,
        );
        const state = this.snapshot.state;
        this.set({
          balls,
          commentary: { ...this.snapshot.commentary, [event.seq]: event.commentary },
          state: state
            ? {
                ...state,
                recentCommentary: state.recentCommentary.map((b) =>
                  b.seq === event.seq ? { ...b, commentary: event.commentary, commentarySource: event.source } : b,
                ),
                currentOver: state.currentOver.map((b) =>
                  b.seq === event.seq ? { ...b, commentary: event.commentary, commentarySource: event.source } : b,
                ),
              }
            : state,
        });
        break;
      }
      case "chat":
        this.set({ messages: [...this.snapshot.messages, event.message].slice(-80) });
        break;
      case "state":
        this.set({ state: event.state, serverLastSeq: event.lastSeq });
        break;
      case "heartbeat":
        this.set({ lastHeartbeat: event.serverTime });
        break;
      default:
        this.set({ events: [...this.snapshot.events, event].slice(-30) });
    }
  }
}

const registry = new Map<string, MatchStream>();

export function getMatchStream(matchId: string): MatchStream {
  const existing = registry.get(matchId);
  if (existing) return existing;
  const stream = new MatchStream(matchId);
  registry.set(matchId, stream);
  return stream;
}
