/**
 * Pure cricket rules engine. No I/O, no framework imports — everything here is
 * unit tested (`tests/engine.test.ts`) and reused by the simulator, the
 * prediction scoring job and the frontend score formatting.
 */

export const BUCKETS = ["0-5", "6-10", "11+"] as const;
export type Bucket = (typeof BUCKETS)[number];

export type ExtraType = "wide" | "noball" | "bye" | "legbye" | null;

export type DeliveryOutcome = {
  batterRuns: number;
  extraType: ExtraType;
  extras: number;
  totalRuns: number;
  isLegal: boolean;
  wicket: boolean;
  wicketType?: string;
  deliveryType: string;
};

export const WICKET_TYPES = ["bowled", "caught", "lbw", "stumped", "runout"] as const;

/**
 * Randomly rolls one delivery using realistic T20 distributions.
 * Wides / no-balls are illegal: they add a run to the total but never advance
 * the ball count of the over.
 */
export function rollDelivery(random: () => number = Math.random): DeliveryOutcome {
  const r = random();

  if (r < 0.028) {
    // wide (occasionally with an extra run run)
    const extraRuns = random() < 0.18 ? 2 : 1;
    return {
      batterRuns: 0,
      extraType: "wide",
      extras: extraRuns,
      totalRuns: extraRuns,
      isLegal: false,
      wicket: false,
      deliveryType: "wide",
    };
  }
  if (r < 0.048) {
    const wicket = random() < 0.12;
    return {
      batterRuns: 1,
      extraType: "noball",
      extras: 1,
      totalRuns: 2,
      isLegal: false,
      wicket,
      wicketType: wicket ? "runout" : undefined,
      deliveryType: "noball",
    };
  }
  if (r < 0.062) {
    const byeRuns = random() < 0.3 ? 4 : 1;
    return {
      batterRuns: 0,
      extraType: byeRuns === 4 ? "bye" : "legbye",
      extras: byeRuns,
      totalRuns: byeRuns,
      isLegal: true,
      wicket: false,
      deliveryType: "byes",
    };
  }

  const legalRoll = random();
  if (legalRoll < 0.34) return legal(0, "dot");
  if (legalRoll < 0.585) return legal(1, "single");
  if (legalRoll < 0.665) return legal(2, "double");
  if (legalRoll < 0.685) return legal(3, "three");
  if (legalRoll < 0.80) return legal(4, "four");
  if (legalRoll < 0.885) return legal(6, "six");
  if (legalRoll < 0.93) {
    return {
      batterRuns: 0,
      extraType: null,
      extras: 0,
      totalRuns: 0,
      isLegal: true,
      wicket: true,
      wicketType: WICKET_TYPES[Math.floor(random() * (WICKET_TYPES.length - 1))],
      deliveryType: "wicket",
    };
  }
  return legal(random() < 0.5 ? 1 : 2, "scramble");
}

function legal(runs: number, deliveryType: string): DeliveryOutcome {
  return {
    batterRuns: runs,
    extraType: null,
    extras: 0,
    totalRuns: runs,
    isLegal: true,
    wicket: false,
    deliveryType: runs === 0 ? "dot" : runs === 4 ? "four" : runs === 6 ? "six" : deliveryType,
  };
}

/** `legalBalls` -> "12.3" style over notation. */
export function oversText(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function completedOvers(legalBalls: number): number {
  return Math.floor(Math.max(0, legalBalls) / 6);
}

export function currentOverNumber(legalBalls: number): number {
  return completedOvers(legalBalls) + 1;
}

export function ballInOver(legalBalls: number): number {
  return (Math.max(0, legalBalls) % 6) + 1;
}

export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return round1((runs / legalBalls) * 6);
}

export function economyRate(runsConceded: number, legalBalls: number): number {
  return runRate(runsConceded, legalBalls);
}

export function strikeRate(runs: number, ballsFaced: number): number {
  if (ballsFaced <= 0) return 0;
  return round1((runs / ballsFaced) * 100);
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Prediction bucket for a total over score (runs off the bat + extras). */
export function bucketForRuns(runs: number): Bucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function isBucket(value: unknown): value is Bucket {
  return typeof value === "string" && (BUCKETS as readonly string[]).includes(value);
}

const BUCKET_INDEX: Record<Bucket, number> = { "0-5": 0, "6-10": 1, "11+": 2 };

/**
 * 10 points for the exact bucket, 3 for an adjacent bucket, 0 otherwise.
 */
export function pointsForPrediction(predicted: Bucket, actual: Bucket): number {
  const distance = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actual]);
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

export function isAdjacentBucket(predicted: Bucket, actual: Bucket): boolean {
  return Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actual]) === 1;
}

/** Strike rotates on odd runs off the bat (byes/legbyes count too) and at the end of an over. */
export function shouldRotateStrike(runsScoredOnDelivery: number, isLastBallOfOver: boolean): boolean {
  return runsScoredOnDelivery % 2 === 1 || isLastBallOfOver;
}

export function formatScore(runs: number, wickets: number): string {
  return `${runs}/${wickets}`;
}

/** Short human label for a delivery, used in the "last six balls" strip. */
export function ballChip(outcome: {
  wicket: WicketLike;
  extraType: ExtraType;
  runs: number;
  totalRuns: number;
}): string {
  if (outcome.wicket) {
    if (outcome.extraType === "noball") return "Nb+W";
    return "W";
  }
  if (outcome.extraType === "wide") return outcome.totalRuns > 1 ? `Wd+${outcome.totalRuns - 1}` : "Wd";
  if (outcome.extraType === "noball") return outcome.runs > 0 ? `Nb+${outcome.runs}` : "Nb";
  if (outcome.extraType === "bye" || outcome.extraType === "legbye") return `${outcome.extraType === "bye" ? "B" : "Lb"}${outcome.totalRuns}`;
  return String(outcome.totalRuns);
}

type WicketLike = { type: string } | null | undefined;

export const TOTAL_OVERS_T20 = 20;
export const LEGAL_BALLS_PER_OVER = 6;
