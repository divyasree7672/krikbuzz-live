/**
 * Shared wire types used by both the API layer and the React client.
 * (This is the `shared/` package of the monorepo layout, inlined so the
 * Next.js build and the tests can import it without a workspace step.)
 */

export type Role = "fan" | "admin";

export type PublicUser = {
  id: string;
  username: string;
  email: string;
  role: Role;
  avatarColor: string;
  createdAt: string;
};

export type WicketPayload = {
  type: string;
  batterOut: string;
  fielder?: string;
} | null;

export type BallDTO = {
  id: number;
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ball: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extras: number;
  extraType: string | null;
  totalRuns: number;
  isLegal: boolean;
  wicket: WicketPayload;
  deliveryType: string;
  commentary: string;
  commentarySource: string;
  timestamp: string;
};

export type BatterStat = {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  onStrike: boolean;
};

export type BowlerStat = {
  name: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  current: boolean;
};

export type MatchSummaryDTO = {
  id: string;
  title: string;
  series: string;
  format: string;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  venue: string;
  city: string;
  status: string;
  featured: boolean;
  toss: string;
  startsAt: string;
  result: string | null;
  currentInnings: number;
  lastSeq: number;
};

export type InningsDTO = {
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  extras: number;
  runRate: number;
  target: number | null;
  closed: boolean;
  summary: string | null;
  highlights: string[] | null;
};

export type MatchStateDTO = {
  match: MatchSummaryDTO;
  live: boolean;
  lastSeq: number;
  innings: InningsDTO;
  inningsList: InningsDTO[];
  score: {
    runs: number;
    wickets: number;
    overs: string;
    legalBalls: number;
    runRate: number;
    target: number | null;
    runsNeeded: number | null;
    ballsRemaining: number | null;
    requiredRunRate: number | null;
  };
  battingTeam: string;
  bowlingTeam: string;
  batters: BatterStat[];
  bowler: BowlerStat | null;
  currentOver: BallDTO[];
  lastBalls: BallDTO[];
  recentCommentary: BallDTO[];
  nextOverForPrediction: number | null;
  predictionLocked: boolean;
};

export type LeaderboardRow = {
  rank: number;
  username: string;
  userId: string;
  totalPoints: number;
  correctPredictions: number;
  totalPredictions: number;
  accuracy: number;
};

export type ChatMessageDTO = {
  id: string;
  matchId: string;
  userId: string;
  username: string;
  text: string;
  createdAt: string;
  avatarColor?: string;
};

export type PredictionDTO = {
  id: string;
  innings: number;
  over: number;
  bucket: string;
  actualRuns: number | null;
  actualBucket: string | null;
  points: number;
  status: string;
  username: string;
  createdAt: string;
};

/** Realtime envelope broadcast on `/ws`. */
export type RealtimeEvent =
  | { type: "hello"; matchId: string; lastSeq: number; serverTime: string }
  | { type: "ball"; seq: number; matchId: string; ball: BallDTO; state?: MatchStateDTO }
  | { type: "commentary"; seq: number; matchId: string; commentary: string; source: string }
  | { type: "wicket"; seq: number; matchId: string; ball: BallDTO; message: string }
  | { type: "over-end"; matchId: string; innings: number; over: number; runs: number; results: PredictionDTO[] }
  | { type: "state"; matchId: string; state: MatchStateDTO; lastSeq: number }
  | { type: "chat"; matchId: string; message: ChatMessageDTO }
  | { type: "innings-summary"; matchId: string; innings: number; summary: string; highlights: string[] }
  | { type: "heartbeat"; serverTime: string };
