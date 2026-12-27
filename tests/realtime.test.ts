import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { GET as openStream } from "@/app/ws/route";
import { bowlOneDelivery, seedDatabase, stopSimulator } from "@/lib/simulator";
import { getMatch } from "@/lib/services/matchState";
import type { RealtimeEvent } from "@/lib/types";

const hasDb = Boolean(process.env.DATABASE_URL);
const suite = hasDb ? describe : describe.skip;

const MATCH = "demo";

async function connect(since: number): Promise<{ response: Response; startedAt: number }> {
  const response = await openStream(new Request(`http://localhost/ws?matchId=${MATCH}&since=${since}`));
  return { response, startedAt: Date.now() };
}

/** Reads an SSE response until `predicate` matches or the deadline passes. */
async function readUntil(
  response: Response,
  predicate: (event: RealtimeEvent) => boolean,
  timeoutMs: number,
): Promise<{ events: RealtimeEvent[]; matchedAt: number | null }> {
  const startedAt = Date.now();
  const body = response.body;
  if (!body) return { events: [], matchedAt: null };
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const events: RealtimeEvent[] = [];
  let buffer = "";
  let matchedAt: number | null = null;
  const deadline = startedAt + timeoutMs;

  try {
    while (Date.now() < deadline) {
      const remaining = deadline - Date.now();
      let readResult: ReadableStreamReadResult<Uint8Array>;
      try {
        readResult = await Promise.race([
          reader.read(),
          new Promise<ReadableStreamReadResult<Uint8Array>>((resolve) =>
            setTimeout(() => resolve({ done: true, value: undefined }), remaining),
          ),
        ]);
      } catch {
        break;
      }
      if (readResult.done) break;
      buffer += decoder.decode(readResult.value, { stream: true });
      let separator = buffer.indexOf("\n\n");
      while (separator >= 0) {
        const chunk = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        separator = buffer.indexOf("\n\n");
        const line = chunk.split("\n").find((entry) => entry.startsWith("data: "));
        if (!line) continue;
        try {
          const event = JSON.parse(line.slice(6)) as RealtimeEvent;
          events.push(event);
          if (predicate(event) && matchedAt === null) matchedAt = Date.now() - startedAt;
        } catch {
          /* ignore malformed frame */
        }
      }
      if (matchedAt !== null) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return { events, matchedAt };
}

suite("realtime stream /ws (integration)", () => {
  beforeAll(async () => {
    stopSimulator();
    await seedDatabase();
    // guarantee at least a few deliveries exist to replay
    const match = await getMatch(MATCH);
    if (!match || match.lastSeq < 5) {
      for (let i = 0; i < 6; i += 1) await bowlOneDelivery(MATCH);
    }
  });

  afterAll(() => stopSimulator());

  it("replays every missed ball in ascending order on connect", async () => {
    const { response } = await connect(0);
    const { events } = await readUntil(response, (event) => event.type === "state", 8000);
    const hello = events.find((event) => event.type === "hello");
    expect(hello).toBeDefined();

    const balls = events.filter((event): event is Extract<RealtimeEvent, { type: "ball" }> => event.type === "ball");
    expect(balls.length).toBeGreaterThan(3);
    const seqs = balls.map((event) => event.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(balls.every((event) => event.ball.matchId === MATCH)).toBe(true);
    expect(balls.every((event) => event.ball.commentary.length > 0)).toBe(true);

    const match = await getMatch(MATCH);
    expect(hello && hello.type === "hello" ? hello.lastSeq : -1).toBe(match?.lastSeq ?? -1);
    response.body?.cancel().catch(() => undefined);
  });

  it("reconnects with since=<lastSeq> and receives only what it missed", async () => {
    const match = await getMatch(MATCH);
    const baseline = match?.lastSeq ?? 0;
    const { response } = await connect(baseline);

    // bowl a delivery after the client is connected
    const bowled = await (async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return bowlOneDelivery(MATCH);
    })();
    expect(bowled).not.toBeNull();
    const expectedSeq = (bowled as { seq: number }).seq;

    const { events, matchedAt } = await readUntil(response, (event) => event.type === "ball" && event.seq >= expectedSeq, 4000);
    const balls = events.filter((event): event is Extract<RealtimeEvent, { type: "ball" }> => event.type === "ball");
    expect(balls.length).toBeGreaterThanOrEqual(1);
    expect(balls[0].seq).toBe(expectedSeq);
    expect(balls.every((event) => event.seq > baseline)).toBe(true);
    expect(matchedAt).not.toBeNull();
    expect((matchedAt ?? 9999) < 1500).toBe(true);
    response.body?.cancel().catch(() => undefined);
  });

  it("delivers every ball to 50 concurrent clients within one second", async () => {
    const match = await getMatch(MATCH);
    const baseline = match?.lastSeq ?? 0;
    const CLIENTS = 50;

    const connections = await Promise.all(Array.from({ length: CLIENTS }, () => connect(baseline)));
    await new Promise((resolve) => setTimeout(resolve, 150)); // let every stream subscribe

    const t0 = Date.now();
    const bowled = await bowlOneDelivery(MATCH);
    expect(bowled).not.toBeNull();
    const expectedSeq = (bowled as { seq: number }).seq;

    const results = await Promise.all(
      connections.map(async ({ response }) => {
        const { events, matchedAt } = await readUntil(response, (event) => event.type === "ball" && event.seq === expectedSeq, 5000);
        response.body?.cancel().catch(() => undefined);
        return { matchedAt, received: events.some((event) => event.type === "ball" && event.seq === expectedSeq) };
      }),
    );

    const received = results.filter((result) => result.received).length;
    const slowest = Math.max(t0 ? 0 : 0, ...results.map((result) => result.matchedAt ?? 99999));
    const elapsed = Date.now() - t0;

    expect(received).toBe(CLIENTS);
    expect(slowest).toBeLessThan(1000);
    expect(elapsed).toBeLessThan(4000);
  }, 20000);

  it("never delivers a duplicate when the client is already up to date", async () => {
    const match = await getMatch(MATCH);
    const baseline = match?.lastSeq ?? 0;
    const { response } = await connect(baseline);
    const { events } = await readUntil(response, (event) => event.type === "state", 5000);
    const balls = events.filter((event) => event.type === "ball");
    expect(balls).toHaveLength(0);
    response.body?.cancel().catch(() => undefined);
  });
});
