import { and, asc, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { balls } from "@/db/schema";
import { subscribe } from "@/lib/realtime/bus";
import { getSharedMatchState } from "@/lib/services/stateCache";
import { mapBall } from "@/lib/services/matchState";
import type { RealtimeEvent } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * GET /ws?matchId=demo&since=0
 *
 * Realtime fan-out stream (Server-Sent Events transport — the HTTP/1.1 safe
 * equivalent of the Socket.IO channel described in the README; the payload
 * contract is identical: `{ "type": "ball", "seq": <int>, ... }`).
 *
 * Replay + live without race conditions:
 *   1. subscribe to the bus FIRST and buffer everything that arrives
 *   2. replay every ball with seq > since straight from PostgreSQL, ascending
 *   3. then drain the buffer, dropping any ball whose seq was already sent
 * A ball committed while step 2 is running is therefore either found in the DB
 * or held in the buffer — never lost, never duplicated, never out of order.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const matchId = url.searchParams.get("matchId") ?? "demo";
  const sinceRaw = Number.parseInt(url.searchParams.get("since") ?? "0", 10);
  const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? sinceRaw : 0;

  const encoder = new TextEncoder();
  let lastSentSeq = since;
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  let heartbeat: NodeJS.Timeout | null = null;
  let flushing = false;
  const buffer: RealtimeEvent[] = [];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: RealtimeEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const drainBuffer = () => {
        while (buffer.length > 0) {
          const event = buffer.shift();
          if (!event) break;
          if (event.type === "ball") {
            if (event.seq <= lastSentSeq) continue; // already replayed → dedupe
            lastSentSeq = event.seq;
          }
          send(event);
        }
      };

      // (1) subscribe before reading the database
      unsubscribe = subscribe(matchId, (event) => {
        buffer.push(event);
        if (flushing) drainBuffer();
      });

      // (2) replay the backlog
      const rows = await db
        .select()
        .from(balls)
        .where(and(eq(balls.matchId, matchId), gt(balls.seq, since)))
        .orderBy(asc(balls.seq))
        .limit(5000);

      send({ type: "hello", matchId, lastSeq: rows.length ? rows[rows.length - 1].seq : since, serverTime: new Date().toISOString() });

      for (const row of rows) {
        if (row.seq <= lastSentSeq) continue;
        lastSentSeq = row.seq;
        send({ type: "ball", matchId, seq: row.seq, ball: mapBall(row) });
      }

      // (3) switch to live
      flushing = true;
      drainBuffer();

      // a snapshot lets a brand new client render instantly
      const state = await getSharedMatchState(matchId, 500);
      if (state) send({ type: "state", matchId, state, lastSeq: state.lastSeq });

      // keep-alive so proxies never idle-close the stream
      heartbeat = setInterval(() => {
        if (closed) return;
        send({ type: "heartbeat", serverTime: new Date().toISOString() });
      }, 15000);
      if (typeof heartbeat.unref === "function") heartbeat.unref();

      request.signal.addEventListener("abort", () => {
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        if (unsubscribe) unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      if (unsubscribe) unsubscribe();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "access-control-allow-origin": "*",
    },
  });
}

/** CORS pre-flight for cross-origin frontends (Vercel ↔ Render deployments). */
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,OPTIONS",
      "access-control-allow-headers": "content-type,authorization",
    },
  });
}
