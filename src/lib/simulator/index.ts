import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { balls, innings, matches, users } from "@/db/schema";
import type { LiveMatchState } from "@/db/schema";
import { config } from "@/lib/config";
import {
  LEGAL_BALLS_PER_OVER,
  currentOverNumber,
  oversText,
  rollDelivery,
  runRate,
  shouldRotateStrike,
} from "@/lib/cricket/engine";
import { COMPLETED_FIXTURES, DEMO_MATCH_ID, TEAMS, UPCOMING_FIXTURES } from "@/lib/cricket/teams";
import { publish } from "@/lib/realtime/bus";
import { generateMatchHighlights } from "@/lib/ai/summary";
import { fallbackCommentary } from "@/lib/ai/commentary";
import { aiAvailable } from "@/lib/ai/provider";
import { mapBall, type BallRow, type MatchRow } from "@/lib/services/matchState";
import { scoreOver } from "@/lib/services/predictions";
import { queueAiCommentary } from "@/lib/services/commentaryJob";
import { hashPassword } from "@/lib/auth";

/**
 * The live ball engine.
 *
 * Guarantees:
 *  - a demo match always exists (id `demo`)
 *  - one delivery every `config.ballIntervalMs` (<= 3s), looping forever
 *  - every delivery is persisted in PostgreSQL with a unique, monotonically
 *    increasing `seq` per match. The sequence is claimed with an atomic
 *    `UPDATE matches SET last_seq = last_seq + 1 ... RETURNING`, so restarts
 *    and concurrent writers can never duplicate or rewind a number.
 *  - wides / no-balls never advance the over
 *  - balls are published to the realtime bus only after the commit
 *  - AI commentary is generated asynchronously and never blocks the tick
 */

/**
 * Simulator bookkeeping lives on `globalThis` so that the instrumentation
 * bundle (which owns the interval) and route-handler bundles (which report
 * status or bowl on demand) always agree — and so the loop can never be
 * started twice in one process.
 */
type SimulatorRuntime = {
  timer: NodeJS.Timeout | null;
  running: boolean;
  startedAt: number | null;
  deliveriesBowled: number;
};
const globalForSim = globalThis as typeof globalThis & { __krikbuzzSimulator?: SimulatorRuntime };
const sim: SimulatorRuntime = (globalForSim.__krikbuzzSimulator ??= {
  timer: null,
  running: false,
  startedAt: null,
  deliveriesBowled: 0,
});

type TickResult = {
  seq: number;
  ball: BallRow;
  inningsEnded: boolean;
  overEnded: boolean;
  wicketFell: boolean;
  closedInnings: { inningsNumber: number; runs: number; wickets: number; legalBalls: number; battingTeam: string; bowlingTeam: string } | null;
  nextInnings: number;
  chaseWon: boolean;
};

function bowlingSide(match: MatchRow, inningsNumber: number): string[] {
  return inningsNumber % 2 === 1 ? match.squadB : match.squadA;
}

function battingSide(match: MatchRow, inningsNumber: number): string[] {
  return inningsNumber % 2 === 1 ? match.squadA : match.squadB;
}

function freshLiveState(match: MatchRow, inningsNumber: number, cycle: number): LiveMatchState {
  const bowling = bowlingSide(match, inningsNumber);
  return {
    innings: inningsNumber,
    striker: battingSide(match, inningsNumber)[0],
    nonStriker: battingSide(match, inningsNumber)[1],
    bowler: bowling[bowling.length - 4] ?? bowling[0],
    nextBatterIndex: 2,
    bowlerPool: [bowling[0]],
    currentOverBalls: [],
    totalOvers: match.totalOvers,
    cycle,
  };
}

/** Idempotent bootstrap: demo match (always), fixtures and demo accounts. */
export async function seedDatabase(): Promise<void> {
  const existing = await db.select().from(matches).where(eq(matches.id, DEMO_MATCH_ID)).limit(1);
  if (existing.length === 0) {
    const demoTeams = { teamA: TEAMS.IND, teamB: TEAMS.AUS };
    const state: LiveMatchState = {
      innings: 1,
      striker: demoTeams.teamA.squad[0],
      nonStriker: demoTeams.teamA.squad[1],
      bowler: demoTeams.teamB.squad[7],
      nextBatterIndex: 2,
      bowlerPool: [demoTeams.teamB.squad[7]],
      currentOverBalls: [],
      totalOvers: 20,
      cycle: 1,
    };
    await db
      .insert(matches)
      .values({
        id: DEMO_MATCH_ID,
        title: `${TEAMS.IND.name} vs ${TEAMS.AUS.name}`,
        series: "Krikbuzz Super Series • Final",
        format: "T20",
        teamA: TEAMS.IND.name,
        teamB: TEAMS.AUS.name,
        teamAShort: TEAMS.IND.short,
        teamBShort: TEAMS.AUS.short,
        squadA: [...TEAMS.IND.squad],
        squadB: [...TEAMS.AUS.squad],
        venue: "Wankhede Stadium",
        city: "Mumbai",
        status: "live",
        featured: true,
        toss: `${TEAMS.IND.name} won the toss and elected to bat`,
        startsAt: new Date(),
        currentInnings: 1,
        lastSeq: 0,
        totalOvers: 20,
        liveState: state,
      })
      .onConflictDoNothing();
    await db
      .insert(innings)
      .values({
        matchId: DEMO_MATCH_ID,
        inningsNumber: 1,
        battingTeam: TEAMS.IND.name,
        bowlingTeam: TEAMS.AUS.name,
      })
      .onConflictDoNothing();
  } else {
    const match = existing[0];
    if (!match.liveState) {
      await db
        .update(matches)
        .set({ liveState: freshLiveState(match, match.currentInnings, 1) })
        .where(eq(matches.id, match.id));
    }
    if (match.status !== "live") {
      await db.update(matches).set({ status: "live" }).where(eq(matches.id, match.id));
    }
    const inningsRows = await db.select().from(innings).where(eq(innings.matchId, match.id));
    if (inningsRows.length === 0) {
      await db.insert(innings).values({
        matchId: match.id,
        inningsNumber: match.currentInnings,
        battingTeam: match.teamA,
        bowlingTeam: match.teamB,
      });
    }
  }

  for (const fixture of UPCOMING_FIXTURES) {
    const teamA = TEAMS[fixture.teamA];
    const teamB = TEAMS[fixture.teamB];
    await db
      .insert(matches)
      .values({
        id: fixture.id,
        title: `${teamA.name} vs ${teamB.name}`,
        format: fixture.format,
        teamA: teamA.name,
        teamB: teamB.name,
        teamAShort: teamA.short,
        teamBShort: teamB.short,
        squadA: [...teamA.squad],
        squadB: [...teamB.squad],
        venue: fixture.venue,
        city: fixture.city,
        status: "upcoming",
        featured: false,
        toss: "Toss yet to take place",
        startsAt: new Date(Date.now() + fixture.startsInHours * 3600 * 1000),
        totalOvers: fixture.format === "ODI" ? 50 : 20,
        liveState: null,
      })
      .onConflictDoNothing();
  }

  for (const fixture of COMPLETED_FIXTURES) {
    const teamA = TEAMS[fixture.teamA];
    const teamB = TEAMS[fixture.teamB];
    await db
      .insert(matches)
      .values({
        id: fixture.id,
        title: `${teamA.name} vs ${teamB.name}`,
        format: "T20",
        teamA: teamA.name,
        teamB: teamB.name,
        teamAShort: teamA.short,
        teamBShort: teamB.short,
        squadA: [...teamA.squad],
        squadB: [...teamB.squad],
        venue: fixture.venue,
        city: fixture.city,
        status: "completed",
        featured: false,
        toss: `${teamA.name} won the toss and elected to bat`,
        startsAt: new Date(Date.now() - fixture.daysAgo * 24 * 3600 * 1000),
        currentInnings: 2,
        totalOvers: 20,
        result: `${fixture.result} • ${teamA.short} ${fixture.scoreA}, ${teamB.short} ${fixture.scoreB}`,
        liveState: null,
      })
      .onConflictDoNothing();
  }

  const demoAccounts = [
    { username: "demo_fan", email: "fan@krikbuzz.live", password: "krikbuzz123", role: "fan", color: "#22c55e" },
    { username: "admin", email: "admin@krikbuzz.live", password: "admin1234", role: "admin", color: "#38bdf8" },
  ] as const;
  for (const account of demoAccounts) {
    const found = await db.select().from(users).where(eq(users.username, account.username)).limit(1);
    if (found.length === 0) {
      await db.insert(users).values({
        username: account.username,
        email: account.email,
        passwordHash: hashPassword(account.password),
        role: account.role,
        avatarColor: account.color,
      });
    }
  }
}

/**
 * Bowls exactly one delivery, atomically. Returns null when the match is not
 * live (e.g. an upcoming or completed fixture).
 */
export async function bowlOneDelivery(matchId: string = DEMO_MATCH_ID): Promise<TickResult | null> {
  const result = await db.transaction(async (tx): Promise<TickResult | null> => {
    // Atomic sequence claim — this also takes the row lock for the transaction.
    const claimed = await tx
      .update(matches)
      .set({ lastSeq: sql`${matches.lastSeq} + 1`, updatedAt: new Date() })
      .where(and(eq(matches.id, matchId), eq(matches.status, "live")))
      .returning();
    const match = claimed[0];
    if (!match || !match.liveState) return null;
    const seq = match.lastSeq;

    const inningsNumber = match.currentInnings;
    let inningsRows = await tx
      .select()
      .from(innings)
      .where(and(eq(innings.matchId, matchId), eq(innings.inningsNumber, inningsNumber)))
      .limit(1);
    if (inningsRows.length === 0) {
      const first = await tx.select().from(innings).where(eq(innings.matchId, matchId)).orderBy(innings.inningsNumber).limit(1);
      const created = await tx
        .insert(innings)
        .values({
          matchId,
          inningsNumber,
          battingTeam: inningsNumber % 2 === 1 ? match.teamA : match.teamB,
          bowlingTeam: inningsNumber % 2 === 1 ? match.teamB : match.teamA,
          target: first[0] ? first[0].runs + 1 : null,
        })
        .returning();
      inningsRows = created;
    }
    const currentInnings = inningsRows[0];
    if (!currentInnings || currentInnings.closed) return null;

    const outcome = rollDelivery();
    const overNumber = currentOverNumber(currentInnings.legalBalls);
    const ballNumber = (currentInnings.legalBalls % LEGAL_BALLS_PER_OVER) + 1;
    const state: LiveMatchState = { ...match.liveState };

    const runOutVictim = outcome.wicketType === "runout" ? state.nonStriker : state.striker;
    const wicketInfo = outcome.wicket
      ? {
          type: outcome.wicketType ?? "bowled",
          batterOut: runOutVictim,
          ...(outcome.wicketType === "caught"
            ? { fielder: bowlingSide(match, inningsNumber)[1 + Math.floor(Math.random() * 9)] }
            : {}),
        }
      : null;
    // a wicket cannot fall off a no-ball (except a run out)
    const countsAsWicket = Boolean(wicketInfo) && (outcome.extraType !== "noball" || wicketInfo?.type === "runout");

    const newLegalBalls = currentInnings.legalBalls + (outcome.isLegal ? 1 : 0);
    const newRuns = currentInnings.runs + outcome.totalRuns;
    const newWickets = currentInnings.wickets + (countsAsWicket ? 1 : 0);
    const newExtras = currentInnings.extras + outcome.extras;
    const overEnded = outcome.isLegal && newLegalBalls % LEGAL_BALLS_PER_OVER === 0;

    const ballRow = (
      await tx
        .insert(balls)
        .values({
          matchId,
          seq,
          innings: inningsNumber,
          over: overNumber,
          ball: ballNumber,
          batter: state.striker,
          nonStriker: state.nonStriker,
          bowler: state.bowler,
          runs: outcome.batterRuns,
          extras: outcome.extras,
          extraType: outcome.extraType,
          totalRuns: outcome.totalRuns,
          isLegal: outcome.isLegal,
          wicket: wicketInfo,
          deliveryType: wicketInfo ? "wicket" : outcome.deliveryType,
          commentary: fallbackCommentary(
            {
              innings: inningsNumber,
              over: overNumber,
              ball: ballNumber,
              batter: state.striker,
              bowler: state.bowler,
              runs: outcome.batterRuns,
              extras: outcome.extras,
              extraType: outcome.extraType,
              totalRuns: outcome.totalRuns,
              wicket: wicketInfo,
            },
            { runs: newRuns, wickets: newWickets, overs: oversText(newLegalBalls) },
          ),
          commentarySource: "fallback",
          timestamp: new Date(),
        })
        .returning()
    )[0];

    // ---- state transitions ----
    if (shouldRotateStrike(outcome.totalRuns, overEnded)) {
      const tmp = state.striker;
      state.striker = state.nonStriker;
      state.nonStriker = tmp;
    }

    if (countsAsWicket && newWickets < 10) {
      const side = battingSide(match, inningsNumber);
      const nextBatter = side[state.nextBatterIndex] ?? side[state.nextBatterIndex % side.length];
      state.striker = nextBatter;
      state.nextBatterIndex += 1;
    }

    if (overEnded) {
      state.currentOverBalls = [];
      const pool = bowlingSide(match, inningsNumber);
      const candidates = pool.filter((name) => name !== state.bowler);
      const preferred = candidates.slice(0, 5);
      state.bowler = preferred[Math.floor(Math.random() * preferred.length)] ?? candidates[0] ?? pool[0];
      state.bowlerPool = [...new Set([...state.bowlerPool, state.bowler])].slice(0, 11);
    } else {
      state.currentOverBalls = [...state.currentOverBalls, outcome.totalRuns].slice(-6);
    }

    const inningsOverByWickets = newWickets >= 10;
    const inningsOverByOvers = newLegalBalls >= match.totalOvers * LEGAL_BALLS_PER_OVER;
    const chaseWon = currentInnings.target !== null && currentInnings.target !== undefined && newRuns >= currentInnings.target;
    const inningsEnded = inningsOverByWickets || inningsOverByOvers || chaseWon;

    await tx
      .update(innings)
      .set({ runs: newRuns, wickets: newWickets, legalBalls: newLegalBalls, extras: newExtras })
      .where(eq(innings.id, currentInnings.id));

    if (!inningsEnded) {
      await tx.update(matches).set({ lastSeq: seq, liveState: state }).where(eq(matches.id, matchId));
      return {
        seq,
        ball: ballRow,
        inningsEnded: false,
        overEnded,
        wicketFell: countsAsWicket,
        closedInnings: null,
        nextInnings: inningsNumber,
        chaseWon: false,
      };
    }

    // ---- innings closed ----
    await tx
      .update(innings)
      .set({ closed: true, closedAt: new Date() })
      .where(eq(innings.id, currentInnings.id));

    const cycle = match.liveState?.cycle ?? 1;
    let nextInnings = inningsNumber;
    let result: string | null = match.result;

    if (inningsNumber === 1 && !chaseWon) {
      nextInnings = 2;
      const target = newRuns + 1;
      const secondRows = await tx
        .select()
        .from(innings)
        .where(and(eq(innings.matchId, matchId), eq(innings.inningsNumber, 2)))
        .limit(1);
      if (secondRows[0]) {
        await tx
          .update(innings)
          .set({ runs: 0, wickets: 0, legalBalls: 0, extras: 0, closed: false, closedAt: null, target, summary: null, highlights: null })
          .where(eq(innings.id, secondRows[0].id));
      } else {
        await tx.insert(innings).values({
          matchId,
          inningsNumber: 2,
          battingTeam: match.teamB,
          bowlingTeam: match.teamA,
          target,
        });
      }
      result = `${currentInnings.battingTeam} set ${match.teamB} a target of ${target}`;
    } else {
      // second innings done (or all out chasing): the demo loops forever.
      nextInnings = 1;
      result = chaseWon
        ? `${currentInnings.battingTeam} won by ${10 - newWickets} wickets`
        : `${currentInnings.battingTeam} fell ${Math.max(0, (currentInnings.target ?? 0) - newRuns - 1)} runs short`;
      const allRows = await tx.select().from(innings).where(eq(innings.matchId, matchId));
      for (const row of allRows) {
        await tx
          .update(innings)
          .set({ runs: 0, wickets: 0, legalBalls: 0, extras: 0, closed: false, closedAt: null, target: null, summary: null, highlights: null })
          .where(eq(innings.id, row.id));
      }
    }

    const nextState = freshLiveState(match, nextInnings, nextInnings === 1 ? cycle + 1 : cycle);
    await tx
      .update(matches)
      .set({ lastSeq: seq, currentInnings: nextInnings, status: "live", result, liveState: nextState, updatedAt: new Date() })
      .where(eq(matches.id, matchId));

    return {
      seq,
      ball: ballRow,
      inningsEnded: true,
      overEnded,
      wicketFell: countsAsWicket,
      closedInnings: {
        inningsNumber,
        runs: newRuns,
        wickets: newWickets,
        legalBalls: newLegalBalls,
        battingTeam: currentInnings.battingTeam,
        bowlingTeam: currentInnings.bowlingTeam,
      },
      nextInnings,
      chaseWon,
    };
  });

  if (!result) return null;
  sim.deliveriesBowled += 1;

  const ball = mapBall(result.ball);
  const closed = result.closedInnings;

  // 1. broadcast the ball (already carries fallback commentary)
  publish(matchId, { type: "ball", seq: ball.seq, matchId, ball });
  if (result.wicketFell && result.ball.wicket) {
    publish(matchId, {
      type: "wicket",
      seq: ball.seq,
      matchId,
      ball,
      message: `WICKET! ${result.ball.wicket.batterOut} ${result.ball.wicket.type} off ${result.ball.bowler}`,
    });
  }

  // 2. score predictions for a completed over — async, never blocks the tick
  if (result.overEnded || result.inningsEnded) {
    const overNumber = result.ball.over;
    const inningsNumber = result.ball.innings;
    void (async () => {
      try {
        const { getOverRuns } = await import("@/lib/services/matchState");
        const overRuns = await getOverRuns(matchId, inningsNumber, overNumber);
        await scoreOver(matchId, inningsNumber, overNumber, overRuns);
      } catch (error) {
        console.error("[krikbuzz:simulator] prediction scoring failed:", error);
      }
    })();
  }

  // 3. AI commentary upgrade (fire and forget, skipped entirely without an AI key)
  if (aiAvailable()) void (async () => {
    try {
      const { getMatchState } = await import("@/lib/services/matchState");
      const state = await getMatchState(matchId);
      queueAiCommentary(matchId, result.ball, {
        battingTeam: state?.battingTeam ?? result.ball.batter,
        bowlingTeam: state?.bowlingTeam ?? "",
        runs: state?.score.runs ?? 0,
        wickets: state?.score.wickets ?? 0,
        overs: state?.score.overs ?? oversText(0),
        runRate: state?.score.runRate ?? runRate(0, 1),
      });
    } catch (error) {
      console.warn("[krikbuzz:simulator] commentary context failed:", error);
    }
  })();

  // 4. innings summary (three AI highlights) — async
  if (closed) {
    void generateMatchHighlights(matchId, closed.inningsNumber, {
      runs: closed.runs,
      wickets: closed.wickets,
      legalBalls: closed.legalBalls,
      battingTeam: closed.battingTeam,
      bowlingTeam: closed.bowlingTeam,
      chaseWon: result.chaseWon,
      nextInnings: result.nextInnings,
    });
  }

  return result;
}

/** Starts the forever-looping simulator. Safe to call repeatedly. */
export function startSimulator(): void {
  if (!config.simulatorEnabled || sim.timer || sim.running) return;
  sim.running = true;
  sim.startedAt = Date.now();

  const tick = async () => {
    try {
      await bowlOneDelivery(DEMO_MATCH_ID);
    } catch (error) {
      console.error("[krikbuzz:simulator] tick failed:", error instanceof Error ? error.message : error);
    }
  };

  void (async () => {
    try {
      await seedDatabase();
      const existing = await db.select().from(balls).where(eq(balls.matchId, DEMO_MATCH_ID)).limit(1);
      if (existing.length === 0) await tick(); // never show an empty scoreboard
    } catch (error) {
      console.error("[krikbuzz:simulator] bootstrap failed:", error);
    }
    sim.timer = setInterval(() => void tick(), config.ballIntervalMs);
    if (typeof sim.timer.unref === "function") sim.timer.unref();
  })();
}

export function stopSimulator(): void {
  if (sim.timer) clearInterval(sim.timer);
  sim.timer = null;
  sim.running = false;
}

export function simulatorStatus() {
  return {
    enabled: config.simulatorEnabled,
    running: sim.running,
    intervalMs: config.ballIntervalMs,
    deliveriesBowledThisProcess: sim.deliveriesBowled,
    startedAt: sim.startedAt ? new Date(sim.startedAt).toISOString() : null,
  };
}
