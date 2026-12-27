import { describe, expect, it } from "vitest";

import {
  BUCKETS,
  LEGAL_BALLS_PER_OVER,
  ballChip,
  ballInOver,
  bucketForRuns,
  completedOvers,
  currentOverNumber,
  economyRate,
  isAdjacentBucket,
  isBucket,
  oversText,
  pointsForPrediction,
  rollDelivery,
  runRate,
  shouldRotateStrike,
  strikeRate,
} from "@/lib/cricket/engine";

/** Deterministic PRNG so the distribution tests are reproducible. */
function seededRandom(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

describe("score maths", () => {
  it("formats overs from legal balls only", () => {
    expect(oversText(0)).toBe("0.0");
    expect(oversText(5)).toBe("0.5");
    expect(oversText(6)).toBe("1.0");
    expect(oversText(37)).toBe("6.1");
    expect(oversText(120)).toBe("20.0");
  });

  it("computes over and ball numbers", () => {
    expect(currentOverNumber(0)).toBe(1);
    expect(currentOverNumber(6)).toBe(2);
    expect(ballInOver(0)).toBe(1);
    expect(ballInOver(6)).toBe(1);
    expect(ballInOver(9)).toBe(4);
    expect(completedOvers(11)).toBe(1);
  });

  it("computes run rate, economy and strike rate", () => {
    expect(runRate(30, 12)).toBe(15);
    expect(runRate(0, 0)).toBe(0);
    expect(economyRate(24, 24)).toBe(6);
    expect(strikeRate(50, 25)).toBe(200);
    expect(strikeRate(10, 0)).toBe(0);
  });
});

describe("prediction buckets and points", () => {
  it("maps over totals to the three buckets", () => {
    expect(bucketForRuns(0)).toBe("0-5");
    expect(bucketForRuns(5)).toBe("0-5");
    expect(bucketForRuns(6)).toBe("6-10");
    expect(bucketForRuns(10)).toBe("6-10");
    expect(bucketForRuns(11)).toBe("11+");
    expect(bucketForRuns(28)).toBe("11+");
  });

  it("awards 10 / 3 / 0 points", () => {
    expect(pointsForPrediction("0-5", "0-5")).toBe(10);
    expect(pointsForPrediction("6-10", "6-10")).toBe(10);
    expect(pointsForPrediction("11+", "11+")).toBe(10);
    expect(pointsForPrediction("0-5", "6-10")).toBe(3);
    expect(pointsForPrediction("6-10", "11+")).toBe(3);
    expect(pointsForPrediction("11+", "6-10")).toBe(3);
    expect(pointsForPrediction("0-5", "11+")).toBe(0);
    expect(pointsForPrediction("11+", "0-5")).toBe(0);
  });

  it("knows which buckets are adjacent", () => {
    expect(isAdjacentBucket("0-5", "6-10")).toBe(true);
    expect(isAdjacentBucket("0-5", "11+")).toBe(false);
    expect(isBucket("6-10")).toBe(true);
    expect(isBucket("7-12")).toBe(false);
    expect(BUCKETS).toHaveLength(3);
  });
});

describe("delivery generation", () => {
  const random = seededRandom(42);

  it("never counts wides or no-balls as legal deliveries", () => {
    let wides = 0;
    let noBalls = 0;
    for (let i = 0; i < 6000; i += 1) {
      const outcome = rollDelivery(random);
      if (outcome.extraType === "wide") {
        wides += 1;
        expect(outcome.isLegal).toBe(false);
        expect(outcome.batterRuns).toBe(0);
        expect(outcome.extras).toBeGreaterThanOrEqual(1);
        expect(outcome.totalRuns).toBe(outcome.extras);
      }
      if (outcome.extraType === "noball") {
        noBalls += 1;
        expect(outcome.isLegal).toBe(false);
        expect(outcome.extras).toBe(1);
        expect(outcome.totalRuns).toBe(outcome.batterRuns + 1);
      }
      if (!outcome.isLegal) {
        expect(["wide", "noball"]).toContain(outcome.extraType);
      }
    }
    expect(wides).toBeGreaterThan(50);
    expect(noBalls).toBeGreaterThan(20);
  });

  it("always reconciles total runs = batter runs + extras", () => {
    for (let i = 0; i < 2000; i += 1) {
      const outcome = rollDelivery(random);
      expect(outcome.totalRuns).toBe(outcome.batterRuns + outcome.extras);
      expect(outcome.deliveryType.length).toBeGreaterThan(0);
    }
  });

  it("produces wickets with a valid dismissal type", () => {
    const types = new Set<string>();
    for (let i = 0; i < 8000; i += 1) {
      const outcome = rollDelivery(random);
      if (outcome.wicket && outcome.wicketType) types.add(outcome.wicketType);
    }
    expect(types.size).toBeGreaterThanOrEqual(3);
  });

  it("rotates the strike on odd runs and at the end of an over", () => {
    expect(shouldRotateStrike(1, false)).toBe(true);
    expect(shouldRotateStrike(3, false)).toBe(true);
    expect(shouldRotateStrike(0, false)).toBe(false);
    expect(shouldRotateStrike(4, false)).toBe(false);
    expect(shouldRotateStrike(0, true)).toBe(true);
    expect(shouldRotateStrike(2, true)).toBe(true);
  });

  it("renders the last-six-ball chips correctly", () => {
    expect(ballChip({ wicket: null, extraType: null, runs: 6, totalRuns: 6 })).toBe("6");
    expect(ballChip({ wicket: null, extraType: null, runs: 4, totalRuns: 4 })).toBe("4");
    expect(ballChip({ wicket: null, extraType: null, runs: 0, totalRuns: 0 })).toBe("0");
    expect(ballChip({ wicket: null, extraType: "wide", runs: 0, totalRuns: 1 })).toBe("Wd");
    expect(ballChip({ wicket: null, extraType: "wide", runs: 0, totalRuns: 2 })).toBe("Wd+1");
    expect(ballChip({ wicket: null, extraType: "noball", runs: 4, totalRuns: 5 })).toBe("Nb+4");
    expect(ballChip({ wicket: { type: "bowled" }, extraType: null, runs: 0, totalRuns: 0 })).toBe("W");
  });

  it("keeps an over at six legal deliveries", () => {
    expect(LEGAL_BALLS_PER_OVER).toBe(6);
  });
});
