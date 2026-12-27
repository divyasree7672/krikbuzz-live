import { EventEmitter } from "node:events";

import { config } from "@/lib/config";
import type { RealtimeEvent } from "@/lib/types";

/**
 * Pub/sub bus for realtime fan-out.
 *
 * IMPORTANT: the singleton lives on `globalThis`. Next.js bundles
 * `instrumentation.ts` (where the simulator runs) separately from route
 * handlers (where `/ws` subscribes); a module-scoped emitter would therefore
 * exist twice in one process and balls would never reach the stream. The
 * global registry guarantees a single bus per Node process.
 *
 * When `REDIS_URL` is configured the bus also uses Redis Pub/Sub so that
 * multiple backend instances (Render/Railway horizontal scaling) all deliver
 * the same balls. Without Redis it falls back to the in-process emitter, which
 * keeps single-instance deployments and local development fully functional.
 *
 * Publishing is fire-and-forget and never awaited by the simulator, so a Redis
 * outage can never block the live scoreboard.
 */

type RedisPub = { publish(channel: string, message: string): Promise<unknown> };
type RedisSub = {
  subscribe(channel: string): Promise<unknown>;
  unsubscribe(channel: string): Promise<unknown>;
  on(event: "message", listener: (channel: string, message: string) => void): unknown;
};

type BusInternals = {
  emitter: EventEmitter;
  channels: Set<string>;
  redisPub: RedisPub | null;
  redisSub: RedisSub | null;
  redisMode: boolean;
  redisInit: Promise<void> | null;
};

const globalForBus = globalThis as typeof globalThis & { __krikbuzzRealtimeBus?: BusInternals };

const bus: BusInternals = (globalForBus.__krikbuzzRealtimeBus ??= {
  emitter: new EventEmitter(),
  channels: new Set<string>(),
  redisPub: null,
  redisSub: null,
  redisMode: false,
  redisInit: null,
});
bus.emitter.setMaxListeners(0);

const channelFor = (matchId: string) => `krikbuzz:match:${matchId}`;

function initRedis(): Promise<void> {
  if (!bus.redisInit) {
    bus.redisInit = (async () => {
      if (!config.redisUrl) return;
      try {
        const { default: Redis } = await import("ioredis");
        const pub = new Redis(config.redisUrl, { maxRetriesPerRequest: 2, enableOfflineQueue: false });
        const sub = pub.duplicate();
        pub.on("error", () => {});
        sub.on("error", () => {});
        sub.on("message", (channel: string, message: string) => {
          try {
            bus.emitter.emit(channel, JSON.parse(message) as RealtimeEvent);
          } catch {
            /* ignore malformed payloads */
          }
        });
        bus.redisPub = pub as unknown as RedisPub;
        bus.redisSub = sub as unknown as RedisSub;
        bus.redisMode = true;
        for (const channel of bus.channels) {
          await sub.subscribe(channel).catch(() => {});
        }
      } catch (error) {
        console.warn("[krikbuzz:bus] Redis unavailable, using in-process fan-out:", error instanceof Error ? error.message : error);
        bus.redisPub = null;
        bus.redisSub = null;
        bus.redisMode = false;
      }
    })();
  }
  return bus.redisInit;
}

void initRedis();

export function publish(matchId: string, event: RealtimeEvent): void {
  const channel = channelFor(matchId);
  // Same-instance subscribers are served first: they never wait on Redis.
  bus.emitter.emit(channel, event);
  if (bus.redisPub) {
    void Promise.resolve(bus.redisPub.publish(channel, JSON.stringify(event))).catch(() => {});
  }
}

type Handler = (event: RealtimeEvent) => void;

export function subscribe(matchId: string, handler: Handler): () => void {
  const channel = channelFor(matchId);
  bus.emitter.on(channel, handler as (event: unknown) => void);

  if (!bus.channels.has(channel)) {
    bus.channels.add(channel);
    if (bus.redisSub) {
      void Promise.resolve(bus.redisSub.subscribe(channel)).catch(() => {});
    } else {
      void initRedis().then(() => {
        if (bus.redisSub && bus.channels.has(channel)) {
          void Promise.resolve(bus.redisSub.subscribe(channel)).catch(() => {});
        }
      });
    }
  }

  return () => {
    bus.emitter.off(channel, handler as (event: unknown) => void);
    if (bus.emitter.listenerCount(channel) === 0) {
      bus.channels.delete(channel);
      if (bus.redisSub) void Promise.resolve(bus.redisSub.unsubscribe(channel)).catch(() => {});
    }
  };
}

export function transportInfo() {
  return {
    mode: bus.redisMode ? "redis" : "local",
    channels: bus.channels.size,
    subscribers: [...bus.channels].reduce((total, channel) => total + bus.emitter.listenerCount(channel), 0),
  };
}
