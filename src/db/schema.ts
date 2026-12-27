import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Krikbuzz Live — persistence layer.
 *
 * Every table mirrors the Prisma models described in the project README
 * (User, Match, Innings, Ball, Prediction, PredictionResult, ChatMessage,
 * Commentary) and enforces the invariants the live engine depends on:
 *  - ball sequence numbers are unique per match (`balls_seq_unique`)
 *  - a fan can only predict once per over (`predictions_unique`)
 *  - chat history is queryable per match ordered by time.
 */

export type UserRole = "fan" | "admin";

export const users = pgTable(
  "users",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    username: text("username").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull().default("fan"),
    avatarColor: text("avatar_color").notNull().default("#22c55e"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("users_username_unique").on(table.username),
    uniqueIndex("users_email_unique").on(table.email),
  ],
);

export type LiveMatchState = {
  innings: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  /** index into the batting side's order for the next batter to walk in */
  nextBatterIndex: number;
  /** bowlers already used in the current innings (no consecutive overs rule) */
  bowlerPool: string[];
  /** deliveries in the current over, newest last, for the "this over" strip */
  currentOverBalls: number[];
  totalOvers: number;
  cycle: number;
};

export const matches = pgTable(
  "matches",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    series: text("series").notNull().default("Krikbuzz Super Series"),
    format: text("format").notNull().default("T20"),
    teamA: text("team_a").notNull(),
    teamB: text("team_b").notNull(),
    teamAShort: text("team_a_short").notNull(),
    teamBShort: text("team_b_short").notNull(),
    squadA: jsonb("squad_a").notNull().$type<string[]>(),
    squadB: jsonb("squad_b").notNull().$type<string[]>(),
    venue: text("venue").notNull().default("Krikbuzz Arena"),
    city: text("city").notNull().default("Mumbai"),
    status: text("status").notNull().default("live"), // live | upcoming | completed
    featured: boolean("featured").notNull().default(false),
    toss: text("toss").notNull().default("India Warriors won the toss and elected to bat"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    currentInnings: integer("current_innings").notNull().default(1),
    /** monotonically increasing delivery counter — never resets, never repeats */
    lastSeq: integer("last_seq").notNull().default(0),
    totalOvers: integer("total_overs").notNull().default(20),
    result: text("result"),
    liveState: jsonb("live_state").$type<LiveMatchState>(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("matches_status_idx").on(table.status)],
);

export const innings = pgTable(
  "innings",
  {
    id: serial("id").primaryKey(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsNumber: integer("innings_number").notNull(),
    battingTeam: text("batting_team").notNull(),
    bowlingTeam: text("bowling_team").notNull(),
    runs: integer("runs").notNull().default(0),
    wickets: integer("wickets").notNull().default(0),
    legalBalls: integer("legal_balls").notNull().default(0),
    extras: integer("extras").notNull().default(0),
    target: integer("target"),
    closed: boolean("closed").notNull().default(false),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    summary: text("summary"),
    highlights: jsonb("highlights").$type<string[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("innings_match_number_unique").on(table.matchId, table.inningsNumber),
    index("innings_match_idx").on(table.matchId),
  ],
);

export type WicketInfo = {
  type: string; // bowled | caught | lbw | runout | stumped
  batterOut: string;
  fielder?: string;
} | null;

export const balls = pgTable(
  "balls",
  {
    id: serial("id").primaryKey(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    innings: integer("innings").notNull(),
    over: integer("over").notNull(),
    ball: integer("ball").notNull(),
    batter: text("batter").notNull(),
    nonStriker: text("non_striker").notNull(),
    bowler: text("bowler").notNull(),
    runs: integer("runs").notNull().default(0),
    extras: integer("extras").notNull().default(0),
    extraType: text("extra_type"), // wide | noball | bye | legbye | null
    totalRuns: integer("total_runs").notNull().default(0),
    isLegal: boolean("is_legal").notNull().default(true),
    wicket: jsonb("wicket").$type<WicketInfo>(),
    deliveryType: text("delivery_type").notNull().default("legal"),
    commentary: text("commentary").notNull().default(""),
    commentarySource: text("commentary_source").notNull().default("fallback"),
    batterRunsTotal: integer("batter_runs_total").notNull().default(0),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("balls_match_seq_unique").on(table.matchId, table.seq),
    index("balls_match_innings_over_idx").on(table.matchId, table.innings, table.over),
    index("balls_match_seq_idx").on(table.matchId, table.seq),
  ],
);

export type PredictionBucket = "0-5" | "6-10" | "11+";

export const predictions = pgTable(
  "predictions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    username: text("username").notNull(),
    innings: integer("innings").notNull(),
    over: integer("over").notNull(),
    bucket: text("bucket").notNull(),
    actualRuns: integer("actual_runs"),
    actualBucket: text("actual_bucket"),
    points: integer("points").notNull().default(0),
    status: text("status").notNull().default("pending"), // pending | scored
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("predictions_unique").on(table.matchId, table.userId, table.innings, table.over),
    index("predictions_match_idx").on(table.matchId),
  ],
);

export const predictionResults = pgTable(
  "prediction_results",
  {
    id: serial("id").primaryKey(),
    predictionId: text("prediction_id").notNull(),
    matchId: text("match_id").notNull(),
    userId: text("user_id").notNull(),
    username: text("username").notNull(),
    innings: integer("innings").notNull(),
    over: integer("over").notNull(),
    predictedBucket: text("predicted_bucket").notNull(),
    actualRuns: integer("actual_runs").notNull(),
    actualBucket: text("actual_bucket").notNull(),
    points: integer("points").notNull().default(0),
    scoredAt: timestamp("scored_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("prediction_results_prediction_unique").on(table.predictionId),
    index("prediction_results_match_idx").on(table.matchId),
    index("prediction_results_user_idx").on(table.userId),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    username: text("username").notNull(),
    text: text("text").notNull(),
    status: text("status").notNull().default("published"), // published | blocked
    moderation: text("moderation").notNull().default("approved"),
    moderationReason: text("moderation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chat_messages_match_idx").on(table.matchId, table.createdAt)],
);

export const commentary = pgTable(
  "commentary",
  {
    id: serial("id").primaryKey(),
    ballId: integer("ball_id").notNull(),
    matchId: text("match_id").notNull(),
    seq: integer("seq").notNull(),
    text: text("text").notNull(),
    source: text("source").notNull().default("ai"), // ai | fallback
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commentary_ball_unique").on(table.ballId),
    index("commentary_match_seq_idx").on(table.matchId, table.seq),
  ],
);

export const matchEvents = pgTable(
  "match_events",
  {
    id: serial("id").primaryKey(),
    matchId: text("match_id").notNull(),
    innings: integer("innings").notNull(),
    type: text("type").notNull(), // innings-summary | innings-break | match-complete
    payload: jsonb("payload").notNull().$type<{ summary?: string; highlights?: string[]; [k: string]: unknown }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("match_events_match_idx").on(table.matchId)],
);
