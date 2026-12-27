import { describe, expect, it } from "vitest";

import { hashPassword, signToken, verifyPassword, verifyToken } from "@/lib/auth";
import { fallbackModeration, moderateMessage } from "@/lib/ai/moderation";
import { buildCommentaryPrompt, cleanCommentary, fallbackCommentary } from "@/lib/ai/commentary";
import { groundedFallbackAnswer } from "@/lib/ai/ask";
import type { GroundedContext } from "@/lib/ai/ask";
import { SlidingWindowRateLimiter, chatSchema, predictionSchema, signupSchema } from "@/lib/validation";
import type { BallDTO } from "@/lib/types";

const contextFixture: GroundedContext = {
  generatedAt: new Date().toISOString(),
  match: {
    id: "demo",
    title: "India Warriors vs Australia Eagles",
    status: "live",
    format: "T20",
    venue: "Wankhede Stadium, Mumbai",
    currentInnings: 1,
    toss: "India Warriors won the toss and elected to bat",
    result: null,
  },
  innings: [
    {
      number: 1,
      battingTeam: "India Warriors",
      bowlingTeam: "Australia Eagles",
      runs: 87,
      wickets: 3,
      overs: "11.4",
      legalBalls: 70,
      runRate: 7.5,
      extras: 6,
      target: null,
      closed: false,
      summary: null,
    },
  ],
  currentBatters: [
    { name: "Virat Kohli", runs: 42, balls: 28, fours: 5, sixes: 1, strikeRate: 150, onStrike: true },
    { name: "Rishabh Pant", runs: 11, balls: 9, fours: 2, sixes: 0, strikeRate: 122.2, onStrike: false },
  ],
  dismissedBatters: [
    { name: "Rohan Sharma", how: "caught" },
    { name: "Ishan Kishan", how: "bowled" },
    { name: "Surya Yadav", how: "lbw" },
  ],
  currentBowler: { name: "Pat Cummins", overs: "2.4", runs: 21, wickets: 2, economy: 7.9 },
  bowlers: [{ name: "Pat Cummins", overs: "2.4", runs: 21, wickets: 2, economy: 7.9 }],
  topScorers: [
    { name: "Virat Kohli", runs: 42, balls: 28, strikeRate: 150 },
    { name: "Rohan Sharma", runs: 19, balls: 14, strikeRate: 135.7 },
  ],
  lastSixDeliveries: [
    { over: "11.4", batter: "Virat Kohli", bowler: "Pat Cummins", result: "1 run", runs: 1, total: 1 },
  ],
  lastOverRuns: 8,
  boundaries: { fours: 9, sixes: 3 },
  wickets: [{ batter: "Rohan Sharma", bowler: "Mitchell Starc", type: "caught", over: "2.3" }],
  partnership: { runs: 24, balls: 18 },
  predictionWindow: { innings: 1, nextOver: 12, locked: false },
};

const ballFixture: BallDTO = {
  id: 1,
  matchId: "demo",
  seq: 12,
  innings: 1,
  over: 3,
  ball: 2,
  batter: "Virat Kohli",
  nonStriker: "Rishabh Pant",
  bowler: "Pat Cummins",
  runs: 6,
  extras: 0,
  extraType: null,
  totalRuns: 6,
  isLegal: true,
  wicket: null,
  deliveryType: "six",
  commentary: "",
  commentarySource: "fallback",
  timestamp: new Date().toISOString(),
};

describe("password hashing and JWT", () => {
  it("hashes with a unique salt and verifies correctly", () => {
    const first = hashPassword("krikbuzz123");
    const second = hashPassword("krikbuzz123");
    expect(first).not.toBe(second);
    expect(first.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("krikbuzz123", first)).toBe(true);
    expect(verifyPassword("krikbuzz123", second)).toBe(true);
    expect(verifyPassword("wrong-password", first)).toBe(false);
    expect(verifyPassword("krikbuzz123", "not-a-hash")).toBe(false);
  });

  it("signs and verifies role-bearing JWTs", () => {
    const token = signToken({ id: "user-1", username: "demo_fan", role: "fan" });
    const payload = verifyToken(token);
    expect(payload?.sub).toBe("user-1");
    expect(payload?.role).toBe("fan");
    expect(verifyToken(`${token}tampered`)).toBeNull();
    expect(verifyToken("garbage")).toBeNull();
  });
});

describe("request validation", () => {
  it("rejects weak signups", () => {
    expect(signupSchema.safeParse({ username: "ab", email: "nope", password: "123" }).success).toBe(false);
    expect(signupSchema.safeParse({ username: "valid_fan", email: "fan@x.com", password: "secret1" }).success).toBe(true);
  });

  it("only accepts the three prediction buckets", () => {
    expect(predictionSchema.safeParse({ innings: 1, over: 4, bucket: "6-10" }).success).toBe(true);
    expect(predictionSchema.safeParse({ innings: 1, over: 4, bucket: "7-9" }).success).toBe(false);
    expect(predictionSchema.safeParse({ innings: 0, over: 4, bucket: "0-5" }).success).toBe(false);
  });

  it("trims and bounds chat text", () => {
    expect(chatSchema.safeParse({ text: "   " }).success).toBe(false);
    expect(chatSchema.safeParse({ text: "What a six!" }).success).toBe(true);
    expect(chatSchema.safeParse({ text: "x".repeat(400) }).success).toBe(false);
  });
});

describe("chat rate limiting (5 messages / 10 seconds)", () => {
  it("allows five then blocks until the window slides", () => {
    let clock = 1_000_000;
    const limiter = new SlidingWindowRateLimiter(5, 10_000, () => clock);
    const key = "demo:user-1";

    for (let i = 0; i < 5; i += 1) {
      expect(limiter.check(key).allowed).toBe(true);
      clock += 100;
    }
    const blocked = limiter.check(key);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    // a different user is unaffected
    expect(limiter.check("demo:user-2").allowed).toBe(true);

    clock += 10_000;
    expect(limiter.check(key).allowed).toBe(true);
  });
});

describe("AI chat moderation", () => {
  it("blocks abuse, slurs, spam and links", async () => {
    expect(fallbackModeration("you are a fucking idiot").approved).toBe(false);
    expect(fallbackModeration("join my telegram: @betting").approved).toBe(false);
    expect(fallbackModeration("visit https://spam.example.com now").approved).toBe(false);
    expect((await moderateMessage("What a massive six!")).approved).toBe(true);
    expect((await moderateMessage("")).approved).toBe(false);
  });

  it("allows ordinary cricket banter", async () => {
    const verdict = await moderateMessage("Cummins needs to bowl a yorker there, poor length");
    expect(verdict.approved).toBe(true);
    expect(["clean"]).toContain(verdict.category);
  });

  it("never throws when the AI provider is unavailable", async () => {
    await expect(moderateMessage("Bumrah is unplayable tonight")).resolves.toBeDefined();
  });
});

describe("AI ball commentary", () => {
  it("produces a fallback line from real delivery data only", () => {
    const line = fallbackCommentary(ballFixture, { runs: 45, wickets: 2, overs: "3.2" });
    expect(line).toContain("SIX");
    expect(line).toContain("Virat Kohli");
    expect(line).toContain("Pat Cummins");
  });

  it("describes wickets and extras", () => {
    const wicket = fallbackCommentary(
      { ...ballFixture, wicket: { type: "bowled", batterOut: "Virat Kohli" } },
      { runs: 45, wickets: 3, overs: "3.2" },
    );
    expect(wicket).toContain("BOWLED");
    const wide = fallbackCommentary({ ...ballFixture, extraType: "wide", runs: 0, totalRuns: 1, extras: 1 }, { runs: 45, wickets: 2, overs: "3.2" });
    expect(wide.toLowerCase()).toContain("wide");
  });

  it("only feeds verified delivery facts to the model", () => {
    const prompt = buildCommentaryPrompt(ballFixture, {
      battingTeam: "India Warriors",
      bowlingTeam: "Australia Eagles",
      runs: 45,
      wickets: 2,
      overs: "3.2",
      runRate: 8.4,
    });
    expect(prompt).toContain("over 3, delivery 2");
    expect(prompt).toContain("SIX runs");
    expect(prompt).toContain("India Warriors");
    expect(prompt).not.toContain("career");
  });

  it("sanitises model output into one line", () => {
    expect(cleanCommentary('\n "SIX! What a hit."\n Second sentence here.')).toBe("SIX! What a hit.");
  });
});

describe("Ask the Match grounding (no-AI fallback)", () => {
  it("answers top scorer, wickets, run rate, batters and bowler from facts", () => {
    expect(groundedFallbackAnswer("Who is the top scorer?", contextFixture)).toContain("Virat Kohli");
    expect(groundedFallbackAnswer("How many wickets have fallen?", contextFixture)).toContain("3 wickets");
    expect(groundedFallbackAnswer("What is the current run rate?", contextFixture)).toContain("7.5");
    expect(groundedFallbackAnswer("Who is batting right now?", contextFixture)).toContain("Virat Kohli");
    expect(groundedFallbackAnswer("Who is bowling right now?", contextFixture)).toContain("Pat Cummins");
    expect(groundedFallbackAnswer("How many runs did the team score?", contextFixture)).toContain("87/3");
    expect(groundedFallbackAnswer("What happened in the last over?", contextFixture)).toContain("8 runs");
  });

  it("says data is unavailable instead of inventing it", () => {
    const empty: GroundedContext = {
      ...contextFixture,
      topScorers: [],
      currentBatters: [],
      currentBowler: null,
      lastOverRuns: null,
      innings: [],
    };
    expect(groundedFallbackAnswer("Who is the top scorer?", empty)).toMatch(/unavailable/i);
    expect(groundedFallbackAnswer("What is the current run rate?", empty)).toMatch(/unavailable/i);
    expect(groundedFallbackAnswer("Who is bowling right now?", empty)).toMatch(/unavailable/i);
  });

  it("declines questions that are not about this match", () => {
    const answer = groundedFallbackAnswer("Write me a python function to sort a list", contextFixture);
    expect(answer).toMatch(/only answer questions about this match/i);
    expect(groundedFallbackAnswer("Who won the football world cup?", contextFixture)).toMatch(/only answer questions about this match/i);
  });
});
