import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { GET as health } from "@/app/api/health/route";
import { POST as signup } from "@/app/api/auth/signup/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as me } from "@/app/api/auth/me/route";
import { GET as listMatches } from "@/app/api/matches/route";
import { GET as matchState } from "@/app/api/matches/[id]/route";
import { GET as listBalls } from "@/app/api/matches/[id]/balls/route";
import { GET as leaderboard } from "@/app/api/matches/[id]/leaderboard/route";
import { GET as listPredictions, POST as postPrediction } from "@/app/api/matches/[id]/predictions/route";
import { GET as listChat, POST as postChat } from "@/app/api/matches/[id]/chat/route";
import { POST as askMatch } from "@/app/api/matches/[id]/ask/route";
import { POST as simulate } from "@/app/api/matches/[id]/simulate/route";

import { db } from "@/db";
import { balls, chatMessages, innings, matches, predictionResults, predictions } from "@/db/schema";
import type { LiveMatchState } from "@/db/schema";
import { bowlOneDelivery, seedDatabase, stopSimulator } from "@/lib/simulator";
import { getMatchState } from "@/lib/services/matchState";
import { chatLimiter } from "@/lib/services/chat";
import { TEAMS } from "@/lib/cricket/teams";
import { bucketForRuns, pointsForPrediction } from "@/lib/cricket/engine";
import type { Bucket } from "@/lib/cricket/engine";

const hasDb = Boolean(process.env.DATABASE_URL);
const suite = hasDb ? describe : describe.skip;

const DEMO = "demo";
/** A second live match owned by the test suite: deterministic, never simulated in the background. */
const TEST_MATCH = "test-live";

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

function request(method: string, url: string, body?: unknown, token?: string): Request {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

async function resetTestMatch() {
  await db.delete(predictionResults).where(eq(predictionResults.matchId, TEST_MATCH));
  await db.delete(predictions).where(eq(predictions.matchId, TEST_MATCH));
  await db.delete(chatMessages).where(eq(chatMessages.matchId, TEST_MATCH));
  await db.delete(balls).where(eq(balls.matchId, TEST_MATCH));
  await db.delete(innings).where(eq(innings.matchId, TEST_MATCH));
  await db.delete(matches).where(eq(matches.id, TEST_MATCH));

  const liveState: LiveMatchState = {
    innings: 1,
    striker: TEAMS.ENG.squad[0],
    nonStriker: TEAMS.ENG.squad[1],
    bowler: TEAMS.PAK.squad[7],
    nextBatterIndex: 2,
    bowlerPool: [TEAMS.PAK.squad[7]],
    currentOverBalls: [],
    totalOvers: 20,
    cycle: 1,
  };
  await db.insert(matches).values({
    id: TEST_MATCH,
    title: `${TEAMS.ENG.name} vs ${TEAMS.PAK.name}`,
    series: "Krikbuzz Integration Suite",
    format: "T20",
    teamA: TEAMS.ENG.name,
    teamB: TEAMS.PAK.name,
    teamAShort: TEAMS.ENG.short,
    teamBShort: TEAMS.PAK.short,
    squadA: [...TEAMS.ENG.squad],
    squadB: [...TEAMS.PAK.squad],
    venue: "Test Oval",
    city: "CI",
    status: "live",
    featured: false,
    toss: `${TEAMS.ENG.name} won the toss and elected to bat`,
    startsAt: new Date(),
    currentInnings: 1,
    lastSeq: 0,
    totalOvers: 20,
    liveState,
  });
  await db.insert(innings).values({
    matchId: TEST_MATCH,
    inningsNumber: 1,
    battingTeam: TEAMS.ENG.name,
    bowlingTeam: TEAMS.PAK.name,
  });
}

suite("API contract (integration, requires DATABASE_URL)", () => {
  const stamp = Date.now();
  const fanUsername = `fan_${stamp}`;
  const fanPassword = "krikbuzz123";
  let fanToken = "";
  let fanId = "";
  let adminToken = "";

  beforeAll(async () => {
    stopSimulator();
    await seedDatabase();
    await resetTestMatch();
    chatLimiter.reset();

    const fanRes = await signup(
      request("POST", "http://localhost/api/auth/signup", {
        username: fanUsername,
        email: `${fanUsername}@krikbuzz.live`,
        password: fanPassword,
      }),
    );
    expect(fanRes.status).toBe(201);
    const fanBody = await json<{ token: string; user: { id: string; role: string } }>(fanRes);
    fanToken = fanBody.token;
    fanId = fanBody.user.id;
    expect(fanBody.user.role).toBe("fan");

    const adminRes = await login(request("POST", "http://localhost/api/auth/login", { username: "admin", password: "admin1234" }));
    expect(adminRes.status).toBe(200);
    adminToken = (await json<{ token: string; user: { role: string } }>(adminRes)).token;
  });

  afterAll(async () => {
    stopSimulator();
    chatLimiter.reset();
  });

  it("GET /api/health returns { status: 'ok' }", async () => {
    const res = await health();
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ status: "ok" });
  });

  it("POST /api/auth/signup returns token + user and rejects duplicates", async () => {
    const duplicate = await signup(
      request("POST", "http://localhost/api/auth/signup", {
        username: fanUsername,
        email: `other_${stamp}@krikbuzz.live`,
        password: fanPassword,
      }),
    );
    expect(duplicate.status).toBe(409);

    const invalid = await signup(request("POST", "http://localhost/api/auth/signup", { username: "x", email: "bad", password: "1" }));
    expect(invalid.status).toBe(400);

    // public signup can never self-assign the admin role
    const escalation = await signup(
      request("POST", "http://localhost/api/auth/signup", {
        username: `sneaky_${stamp}`,
        email: `sneaky_${stamp}@krikbuzz.live`,
        password: fanPassword,
        role: "admin",
      }),
    );
    expect(escalation.status).toBe(201);
    expect((await json<{ user: { role: string } }>(escalation)).user.role).toBe("fan");
  });

  it("POST /api/auth/login validates credentials", async () => {
    const good = await login(request("POST", "http://localhost/api/auth/login", { username: fanUsername, password: fanPassword }));
    expect(good.status).toBe(200);
    const body = await json<{ token: string; user: { username: string; role: string } }>(good);
    expect(body.token.length).toBeGreaterThan(20);
    expect(body.user.username).toBe(fanUsername);
    expect(body.user.role).toBe("fan");

    const bad = await login(request("POST", "http://localhost/api/auth/login", { username: fanUsername, password: "nope" }));
    expect(bad.status).toBe(401);

    const unknown = await login(request("POST", "http://localhost/api/auth/login", { username: "ghost_user", password: "whatever" }));
    expect(unknown.status).toBe(401);
  });

  it("JWT auth: /api/auth/me accepts valid tokens and rejects tampered ones", async () => {
    const ok = await me(request("GET", "http://localhost/api/auth/me", undefined, fanToken));
    expect(ok.status).toBe(200);
    expect((await json<{ user: { username: string } }>(ok)).user.username).toBe(fanUsername);

    const tampered = await me(request("GET", "http://localhost/api/auth/me", undefined, `${fanToken}x`));
    expect((await json<{ user: unknown }>(tampered)).user).toBeNull();

    const anonymous = await me(request("GET", "http://localhost/api/auth/me"));
    expect((await json<{ user: unknown }>(anonymous)).user).toBeNull();
  });

  it("POST /api/matches/:id/simulate is admin-only and sequence-safe", async () => {
    const anonymous = await simulate(request("POST", `http://localhost/api/matches/${DEMO}/simulate`, { deliveries: 1 }), ctx(DEMO));
    expect(anonymous.status).toBe(401);

    const asFan = await simulate(request("POST", `http://localhost/api/matches/${DEMO}/simulate`, { deliveries: 1 }, fanToken), ctx(DEMO));
    expect(asFan.status).toBe(403);

    const asAdmin = await simulate(request("POST", `http://localhost/api/matches/${DEMO}/simulate`, { deliveries: 3 }, adminToken), ctx(DEMO));
    expect(asAdmin.status).toBe(200);
    const body = await json<{ bowledSequences: number[]; lastSeq: number }>(asAdmin);
    expect(body.bowledSequences).toHaveLength(3);
    expect(body.bowledSequences[1]).toBe(body.bowledSequences[0] + 1);
    expect(body.bowledSequences[2]).toBe(body.bowledSequences[1] + 1);
    expect(body.lastSeq).toBe(body.bowledSequences[2]);
    stopSimulator();
  });

  it("GET /api/matches returns live, upcoming and recent fixtures", async () => {
    const res = await listMatches();
    expect(res.status).toBe(200);
    const body = await json<{ live: { id: string }[]; upcoming: unknown[]; recent: unknown[]; featured: { id: string } }>(res);
    expect(body.live.some((match) => match.id === DEMO)).toBe(true);
    expect(body.upcoming.length).toBeGreaterThan(0);
    expect(body.recent.length).toBeGreaterThan(0);
    expect(body.featured.id).toBe(DEMO);
  });

  it("GET /api/matches/:id returns a full scoreboard snapshot", async () => {
    const res = await matchState(request("GET", `http://localhost/api/matches/${DEMO}`), ctx(DEMO));
    expect(res.status).toBe(200);
    const body = await json<{
      match: { id: string };
      score: { runs: number; wickets: number; overs: string; runRate: number };
      batters: unknown[];
      bowler: unknown;
      lastBalls: unknown[];
      nextOverForPrediction: number | null;
    }>(res);
    expect(body.match.id).toBe(DEMO);
    expect(typeof body.score.runs).toBe("number");
    expect(body.score.overs).toMatch(/^\d+\.\d$/);
    expect(body.batters.length).toBeGreaterThanOrEqual(2);
    expect(body.lastBalls.length).toBeGreaterThan(0);

    const missing = await matchState(request("GET", "http://localhost/api/matches/does-not-exist"), ctx("does-not-exist"));
    expect(missing.status).toBe(404);
  });

  it("GET /api/matches/:id/balls?since= replays ascending, unique, commented balls", async () => {
    // bowl a known number of deliveries into the isolated test match
    const bowled: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const result = await bowlOneDelivery(TEST_MATCH);
      expect(result).not.toBeNull();
      bowled.push((result as { seq: number }).seq);
    }
    expect(bowled).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    const all = await listBalls(request("GET", `http://localhost/api/matches/${TEST_MATCH}/balls?since=0`), ctx(TEST_MATCH));
    expect(all.status).toBe(200);
    const body = await json<{ balls: { seq: number; commentary: string; matchId: string; innings: number; over: number; ball: number }[]; lastSeq: number }>(all);
    expect(body.balls.map((ball) => ball.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(body.balls.every((ball) => ball.matchId === TEST_MATCH)).toBe(true);
    expect(body.balls.every((ball) => ball.commentary.length > 0)).toBe(true);
    expect(body.balls.every((ball) => ball.over >= 1 && ball.ball >= 1 && ball.ball <= 6)).toBe(true);
    expect(body.lastSeq).toBe(8);

    const tail = await listBalls(request("GET", `http://localhost/api/matches/${TEST_MATCH}/balls?since=8`), ctx(TEST_MATCH));
    expect((await json<{ balls: unknown[] }>(tail)).balls).toHaveLength(0);

    const partial = await listBalls(request("GET", `http://localhost/api/matches/${TEST_MATCH}/balls?since=5`), ctx(TEST_MATCH));
    expect((await json<{ balls: { seq: number }[] }>(partial)).balls.map((ball) => ball.seq)).toEqual([6, 7, 8]);
  });

  it("predictions: locked once the over starts, one per user per over, scored 10/3/0", async () => {
    // over 1 is already in the past (8 deliveries bowled above)
    const pastOver = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 1, over: 1, bucket: "6-10" }, fanToken),
      ctx(TEST_MATCH),
    );
    expect(pastOver.status).toBe(409);

    // the over currently in play is locked the moment its first ball is bowled
    const inPlay = await getMatchState(TEST_MATCH);
    const startedOver = inPlay?.currentOver[inPlay.currentOver.length - 1]?.over;
    expect(startedOver).toBeDefined();
    const locked = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 1, over: startedOver, bucket: "6-10" }, fanToken),
      ctx(TEST_MATCH),
    );
    expect(locked.status).toBe(409);
    expect((await json<{ locked: boolean }>(locked)).locked).toBe(true);

    const past = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 2, over: 1, bucket: "6-10" }, fanToken),
      ctx(TEST_MATCH),
    );
    expect(past.status).toBe(409);

    const farFuture = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 1, over: 15, bucket: "6-10" }, fanToken),
      ctx(TEST_MATCH),
    );
    expect(farFuture.status).toBe(422);

    const anonymous = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 1, over: 2, bucket: "0-5" }),
      ctx(TEST_MATCH),
    );
    expect(anonymous.status).toBe(401);

    const badBucket = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 1, over: 2, bucket: "12-20" }, fanToken),
      ctx(TEST_MATCH),
    );
    expect(badBucket.status).toBe(400);

    const stateBefore = await getMatchState(TEST_MATCH);
    const openOver = stateBefore?.nextOverForPrediction;
    expect(openOver).not.toBeNull();

    const first = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 1, over: openOver, bucket: "6-10" }, fanToken),
      ctx(TEST_MATCH),
    );
    expect(first.status).toBe(201);
    const created = await json<{ prediction: { bucket: string; status: string; points: number } }>(first);
    expect(created.prediction.bucket).toBe("6-10");
    expect(created.prediction.status).toBe("pending");

    const duplicate = await postPrediction(
      request("POST", `http://localhost/api/matches/${TEST_MATCH}/predictions`, { innings: 1, over: openOver, bucket: "0-5" }, fanToken),
      ctx(TEST_MATCH),
    );
    expect(duplicate.status).toBe(409);

    // bowl until that over completes so the prediction is scored
    let guard = 0;
    let state = await getMatchState(TEST_MATCH);
    while ((state?.score.legalBalls ?? 0) < (openOver as number) * 6 && guard < 40) {
      await bowlOneDelivery(TEST_MATCH);
      guard += 1;
      state = await getMatchState(TEST_MATCH);
    }
    expect(guard).toBeLessThan(40);

    type PredictionRow = { over: number; bucket: string; status: string; actualRuns: number | null; actualBucket: string | null; points: number };
    // over-end scoring is dispatched asynchronously by the engine (never blocking the tick)
    let scored: PredictionRow | undefined;
    for (let attempt = 0; attempt < 25 && !scored; attempt += 1) {
      const pollRes = await listPredictions(request("GET", `http://localhost/api/matches/${TEST_MATCH}/predictions`, undefined, fanToken), ctx(TEST_MATCH));
      const rows = (await json<{ predictions: PredictionRow[] }>(pollRes)).predictions;
      scored = rows.find((prediction) => prediction.over === openOver && prediction.status === "scored");
      if (!scored) await new Promise((resolve) => setTimeout(resolve, 150));
    }

    const mine = await listPredictions(request("GET", `http://localhost/api/matches/${TEST_MATCH}/predictions`, undefined, fanToken), ctx(TEST_MATCH));
    expect(mine.status).toBe(200);
    const list = (await json<{ predictions: PredictionRow[] }>(mine)).predictions;
    expect(list.length).toBeGreaterThan(0);
    expect(scored).toBeDefined();
    expect(scored?.status).toBe("scored");
    expect(typeof scored?.actualRuns).toBe("number");
    expect(scored?.actualBucket).toBe(bucketForRuns(scored?.actualRuns ?? 0));
    expect(scored?.points).toBe(pointsForPrediction("6-10", scored?.actualBucket as Bucket));
    expect([0, 3, 10]).toContain(scored?.points);

    const board = await leaderboard(request("GET", `http://localhost/api/matches/${TEST_MATCH}/leaderboard`, undefined, fanToken), ctx(TEST_MATCH));
    expect(board.status).toBe(200);
    const boardBody = await json<{ leaderboard: { userId: string; rank: number; totalPoints: number; correctPredictions: number; totalPredictions: number; accuracy: number }[]; you: { totalPoints: number; rank: number } | null }>(board);
    const row = boardBody.leaderboard.find((entry) => entry.userId === fanId);
    expect(row).toBeDefined();
    expect(row?.totalPoints).toBe(scored?.points);
    expect(row?.totalPredictions).toBe(1);
    expect(boardBody.you?.totalPoints).toBe(scored?.points);
  });

  it("GET /api/matches/:id/leaderboard returns rank, points, correct and accuracy", async () => {
    const res = await leaderboard(request("GET", `http://localhost/api/matches/${TEST_MATCH}/leaderboard`, undefined, fanToken), ctx(TEST_MATCH));
    expect(res.status).toBe(200);
    const body = await json<{ leaderboard: { rank: number; username: string; totalPoints: number; correctPredictions: number; accuracy: number }[] }>(res);
    expect(Array.isArray(body.leaderboard)).toBe(true);
    for (const row of body.leaderboard) {
      expect(typeof row.rank).toBe("number");
      expect(typeof row.username).toBe("string");
      expect(typeof row.totalPoints).toBe("number");
      expect(typeof row.correctPredictions).toBe("number");
      expect(row.accuracy).toBeGreaterThanOrEqual(0);
      expect(row.accuracy).toBeLessThanOrEqual(100);
    }
    const ranks = body.leaderboard.map((row) => row.rank);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });

  it("chat: publishes clean messages, blocks abuse with 422 and rate limits at 5/10s", async () => {
    const clean = await postChat(request("POST", `http://localhost/api/matches/${TEST_MATCH}/chat`, { text: "What a great six!" }, fanToken), ctx(TEST_MATCH));
    expect(clean.status).toBe(201);
    const cleanBody = await json<{ message: { text: string; username: string; createdAt: string; matchId: string } }>(clean);
    expect(cleanBody.message.text).toBe("What a great six!");
    expect(cleanBody.message.username).toBe(fanUsername);
    expect(cleanBody.message.matchId).toBe(TEST_MATCH);
    expect(typeof cleanBody.message.createdAt).toBe("string");

    const abusive = await postChat(request("POST", `http://localhost/api/matches/${TEST_MATCH}/chat`, { text: "you are a fucking idiot" }, fanToken), ctx(TEST_MATCH));
    expect(abusive.status).toBe(422);
    const abusiveBody = await json<{ error: string; moderation: { approved: boolean; category: string } }>(abusive);
    expect(abusiveBody.moderation.approved).toBe(false);

    const spam = await postChat(request("POST", `http://localhost/api/matches/${TEST_MATCH}/chat`, { text: "buy now https://spam.example.com" }, fanToken), ctx(TEST_MATCH));
    expect(spam.status).toBe(422);

    const empty = await postChat(request("POST", `http://localhost/api/matches/${TEST_MATCH}/chat`, { text: "   " }, fanToken), ctx(TEST_MATCH));
    expect(empty.status).toBe(400);

    const anonymous = await postChat(request("POST", `http://localhost/api/matches/${TEST_MATCH}/chat`, { text: "hello" }), ctx(TEST_MATCH));
    expect(anonymous.status).toBe(401);

    // 1 clean + 2 blocked already consumed the window → the next attempts trip the limiter
    const codes: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await postChat(request("POST", `http://localhost/api/matches/${TEST_MATCH}/chat`, { text: `Great delivery ${i}` }, fanToken), ctx(TEST_MATCH));
      codes.push(res.status);
      if (res.status === 429) break;
    }
    expect(codes).toContain(429);
    expect(codes.filter((code) => code === 201).length).toBeLessThanOrEqual(5);

    const history = await listChat(request("GET", `http://localhost/api/matches/${TEST_MATCH}/chat`), ctx(TEST_MATCH));
    expect(history.status).toBe(200);
    const messages = (await json<{ messages: { text: string }[] }>(history)).messages;
    expect(messages.some((message) => message.text === "What a great six!")).toBe(true);
    expect(messages.some((message) => message.text.includes("fucking"))).toBe(false);
    expect(messages.some((message) => message.text.includes("spam.example.com"))).toBe(false);
  });

  it("POST /api/matches/:id/ask returns a grounded answer and refuses off-topic questions", async () => {
    const res = await askMatch(request("POST", `http://localhost/api/matches/${TEST_MATCH}/ask`, { question: "Who is the top scorer?" }, fanToken), ctx(TEST_MATCH));
    expect(res.status).toBe(200);
    const body = await json<{ answer: string }>(res);
    expect(typeof body.answer).toBe("string");
    expect(body.answer.length).toBeGreaterThan(10);

    const facts = await getMatchState(TEST_MATCH);
    const topBatter = [...(facts?.batters ?? [])].sort((a, b) => b.runs - a.runs)[0];
    if (topBatter && topBatter.runs > 0) {
      expect(body.answer).toMatch(new RegExp(topBatter.name.split(" ").slice(-1)[0], "i"));
    }

    const invalid = await askMatch(request("POST", `http://localhost/api/matches/${TEST_MATCH}/ask`, { question: "" }, fanToken), ctx(TEST_MATCH));
    expect(invalid.status).toBe(400);

    const offTopic = await askMatch(request("POST", `http://localhost/api/matches/${TEST_MATCH}/ask`, { question: "Write a poem about the ocean" }, fanToken), ctx(TEST_MATCH));
    const offTopicBody = await json<{ answer: string }>(offTopic);
    expect(offTopicBody.answer.length).toBeGreaterThan(0);
    expect(offTopicBody.answer).not.toMatch(/\d+\/\d+ in \d+\.\d overs/);

    const missingMatch = await askMatch(request("POST", "http://localhost/api/matches/ghost/ask", { question: "What is the score?" }, fanToken), ctx("ghost"));
    expect((await json<{ answer: string }>(missingMatch)).answer).toMatch(/not available/i);
  });

  it("upcoming and completed matches never bowl", async () => {
    const upcoming = await simulate(request("POST", "http://localhost/api/matches/eng-vs-pak/simulate", { deliveries: 1 }, adminToken), ctx("eng-vs-pak"));
    expect(upcoming.status).toBe(200);
    expect((await json<{ bowledSequences: number[] }>(upcoming)).bowledSequences).toHaveLength(0);
    stopSimulator();
  });
});
