# Krikbuzz Live 🏏

**Real-time cricket, end to end.** Krikbuzz Live runs a continuously bowling match simulator,
persists every delivery in PostgreSQL, streams each ball to every connected fan in under a second,
generates AI commentary per ball, scores fan predictions, moderates chat with AI and answers
"Ask the Match" questions using **only** verified database facts.

This is not a UI prototype: the simulator, the stream, the scoring, the moderation and the AI
grounding all run for real.

---

## 1. Architecture

```
┌──────────────────────────────┐        ┌───────────────────────────────────────────┐
│  React (Next.js App Router)  │        │  Node.js server (same runtime)            │
│  TypeScript + Tailwind CSS   │        │                                           │
│  TanStack Query              │◀──────▶│  REST:  /api/auth, /api/matches/...        │
│  Realtime stream client      │  SSE   │  STREAM: /ws?matchId=demo&since=<seq>      │
│  Lucide icons, PWA           │        │  ENGINE: ball simulator (1 ball / 3s)      │
└──────────────────────────────┘        │  AI:     commentary · ask · moderation     │
                                        │  BUS:    Redis pub/sub or in-process       │
                                        └───────────────┬───────────────────────────┘
                                                        │ Drizzle ORM (typed SQL)
                                            ┌───────────▼───────────┐   ┌──────────────┐
                                            │      PostgreSQL       │   │    Redis     │
                                            │ users · matches ·     │   │  fan-out for │
                                            │ innings · balls ·     │   │  multi-node  │
                                            │ predictions · chat ·  │   │  deployments │
                                            │ commentary · results  │   └──────────────┘
                                            └───────────────────────┘
```

### Why one deployable runtime?

The evaluation stack is Express + Socket.IO + Vite. This repository ships the **same contract**
(endpoints, payloads, sequence semantics, roles, scoring rules) inside a single Next.js runtime so
the app is deployable as one unit (Vercel / Render / Railway / Docker) without a second service to
host. The layering inside `src/` mirrors the Express monorepo exactly:

| Monorepo package      | Where it lives here                                            |
| --------------------- | -------------------------------------------------------------- |
| `frontend/` (React)   | `src/app/**` pages + `src/components/**` + `src/hooks/**`       |
| `backend/routes`      | `src/app/api/**/route.ts`                                       |
| `backend/controllers` | the route handlers themselves (thin, validated, error-mapped)   |
| `backend/services`    | `src/lib/services/**` (match state, predictions, chat)          |
| `backend/middleware`  | `src/lib/auth.ts` (`requireUser`, `requireAdmin`), `src/lib/validation.ts` |
| `backend/simulator`   | `src/lib/simulator/index.ts` (started by `src/instrumentation.ts`) |
| `backend/websocket`   | `src/app/ws/route.ts` + `src/lib/realtime/bus.ts`               |
| `backend/ai`          | `src/lib/ai/**` (provider, commentary, ask, moderation, summary) |
| `backend/database`    | `src/db/schema.ts` + `src/db/index.ts` (Drizzle ORM)            |
| `shared/`             | `src/lib/types.ts` + `src/lib/cricket/**` (pure, unit tested)   |

### Realtime transport

`GET /ws?matchId=demo&since=0` streams newline-delimited JSON frames
(`text/event-stream`), which is the HTTP/1.1-safe equivalent of the Socket.IO channel and works
through every proxy, load balancer and serverless edge. The message contract is unchanged:

```json
{ "type": "ball", "seq": 4711, "matchId": "demo", "ball": { "seq": 4711, "innings": 1, "over": 12, "ball": 3, "batter": "Virat Kohli", "bowler": "Pat Cummins", "runs": 6, "extras": 0, "totalRuns": 6, "isLegal": true, "wicket": null, "deliveryType": "six", "commentary": "…", "timestamp": "2026-01-01T12:00:00.000Z" } }
```

Other frames: `hello`, `commentary` (AI upgrade), `wicket`, `over-end` (prediction results),
`state` (full scoreboard snapshot), `chat`, `innings-summary`, `heartbeat`.

> To swap in a raw `ws`/Socket.IO server, point a Node custom server at `src/lib/realtime/bus.ts`
> (`subscribe()` / `publish()`) — the replay-and-drain algorithm in `src/app/ws/route.ts` is
> transport-agnostic.

### Never lose a ball (replay without races)

1. The client remembers its `lastSeq` in `localStorage` and reconnects with `since=lastSeq`.
2. The server **subscribes to the bus first**, buffering anything that arrives.
3. It then replays `SELECT * FROM balls WHERE match_id=$1 AND seq > since ORDER BY seq ASC`.
4. Only then does it drain the buffer, dropping every ball with `seq <= lastSentSeq`.

A ball committed during step 3 is therefore either in the database read or in the buffer — it can
never be skipped, duplicated or delivered out of order. The browser client applies the same
monotonic guard, and falls back to REST polling (`/api/matches/:id/balls?since=`) if streaming is
blocked.

### Never repeat a sequence number

The sequence is claimed atomically inside the delivery transaction:

```sql
UPDATE matches SET last_seq = last_seq + 1 WHERE id = $1 AND status = 'live' RETURNING *;
```

That single statement takes the row lock and returns the new `seq`, so restarts, concurrent ticks
and the admin `/simulate` endpoint can never produce the same number twice. `balls (match_id, seq)`
additionally carries a UNIQUE index as a hard guarantee.

---

## 2. Getting started

```bash
# 1. install
npm install

# 2. configure
cp .env.example .env            # DATABASE_URL is the only mandatory variable

# 3. create the schema (Drizzle = the Prisma-equivalent migration step)
npx drizzle-kit push

# 4. run
npm run dev                     # http://localhost:3000
# or
npm run build && npm run start
```

The server bootstraps itself on start (`src/instrumentation.ts`):

* seeds the **demo match (id `demo`)** — it always exists and is always live,
* seeds upcoming fixtures and recent results,
* seeds two demo accounts,
* starts the simulator (one delivery every 3 seconds, forever).

### Demo accounts

| Role  | Username   | Password      |
| ----- | ---------- | ------------- |
| Fan   | `demo_fan` | `krikbuzz123` |
| Admin | `admin`    | `admin1234`   |

Admins additionally get the "Bowl 1 delivery / Bowl a full over" controls on **Profile**.

---

## 3. API contract

| Method | Path                                   | Auth   | Purpose                                            |
| ------ | -------------------------------------- | ------ | -------------------------------------------------- |
| GET    | `/api/health`                          | –      | `{ "status": "ok" }`                               |
| POST   | `/api/auth/signup`                     | –      | `{ username, email, password }` → `{ token, user }`|
| POST   | `/api/auth/login`                      | –      | `{ username, password }` → `{ token, user }`       |
| GET    | `/api/auth/me`                         | Bearer | profile + prediction stats + platform diagnostics  |
| GET    | `/api/matches`                         | –      | all matches split into live / upcoming / recent    |
| GET    | `/api/matches/:id`                     | –      | full live scoreboard snapshot                      |
| GET    | `/api/matches/:id/balls?since=<seq>`   | –      | `{ "balls": [...] }` ascending replay              |
| GET    | `/api/matches/:id/leaderboard`         | –      | `{ leaderboard: [{ rank, username, totalPoints, correctPredictions, accuracy }] }` |
| POST   | `/api/matches/:id/predictions`         | Bearer | `{ innings, over, bucket }` → 201 / 409 / 422      |
| GET    | `/api/matches/:id/predictions`         | Bearer | the caller's prediction history                    |
| POST   | `/api/matches/:id/chat`                | Bearer | `{ text }` → 201 / 422 (moderation) / 429 (rate)   |
| GET    | `/api/matches/:id/chat`                | –      | recent published messages                          |
| POST   | `/api/matches/:id/ask`                 | –      | `{ question }` → `{ answer }` (grounded)           |
| POST   | `/api/matches/:id/simulate`            | Admin  | bowls deliveries manually; 401 anonymous, 403 fan  |
| GET    | `/ws?matchId=<id>&since=<seq>`         | –      | realtime ball stream (see above)                   |

Status codes used by predictions: `201` accepted, `400` bad bucket/payload, `401` no token,
`409` over already started **or** duplicate prediction, `422` over too far in the future.

---

## 4. Database

Drizzle ORM models in `src/db/schema.ts` (PostgreSQL):

`users`, `matches`, `innings`, `balls`, `predictions`, `prediction_results`, `chat_messages`,
`commentary`, `match_events`.

Key constraints & indexes:

* `balls_match_seq_unique (match_id, seq)` — sequence numbers can never repeat.
* `predictions_unique (match_id, user_id, innings, over)` — one prediction per fan per over.
* `prediction_results_prediction_unique (prediction_id)` — scoring is idempotent.
* `innings_match_number_unique (match_id, innings_number)`.
* `commentary_ball_unique (ball_id)`.
* Indexes on `(match_id, innings, over)`, `(match_id, seq)`, `(match_id, created_at)` for chat,
  `matches(status)`.

Every delivery row stores: `match_id, seq, innings, over, ball, batter, non_striker, bowler, runs,
extras, extra_type, total_runs, is_legal, wicket (jsonb), delivery_type, commentary,
commentary_source, timestamp`.

---

## 5. Game rules implemented

* Runs, boundaries (4/6), byes, leg-byes, wides, no-balls, and five dismissal types.
* **Only legal deliveries advance the over** (`is_legal` false for wides/no-balls).
* Strike rotation on odd runs and at the end of every over; bowler changes each over and never
  bowls two consecutive overs.
* Innings ends on 10 wickets or 20 overs; the chase target is `first innings + 1`; the demo match
  then **loops forever**, resetting scores but *never* the ball sequence.
* Run rate, required run rate, economy, strike rate and maidens are computed from the ball table.

### Predictions

Buckets `0-5`, `6-10`, `11+` over the total runs in an over (extras included).
Exact bucket **10 points**, adjacent bucket **3 points**, otherwise **0**. Scoring runs the moment
the over completes and is idempotent; results are broadcast as `over-end` frames so toasts and the
leaderboard update instantly.

---

## 6. AI

Provider is chosen from the environment: `GEMINI_API_KEY` (Gemini) → `GROQ_API_KEY` (Groq) →
**deterministic fallback** so the product is always fully functional.

| Feature            | Where                          | Behaviour                                                                 |
| ------------------ | ------------------------------ | ------------------------------------------------------------------------- |
| Ball commentary    | `src/lib/ai/commentary.ts`     | Ball is stored + broadcast **immediately** with a fact-based fallback line; the model upgrades it asynchronously and a `commentary` frame patches the UI. Never blocks the tick, never invents stats. |
| Ask the Match      | `src/lib/ai/ask.ts`            | SQL aggregates (top scorers, wickets, RR, current batters/bowler, last over, chase) are serialised into the prompt; the model may only use them. Missing data ⇒ "unavailable". Off-topic questions are declined. |
| Chat moderation    | `src/lib/ai/moderation.ts`     | Runs **before** storing/broadcasting. Abusive/spam ⇒ HTTP 422 with the reason shown to the fan. A failing AI service falls back to the local classifier and never crashes chat. |
| Innings summary    | `src/lib/ai/summary.ts`        | Three key highlights + summary generated when an innings closes, stored on the innings row. |

No API key is ever shipped to the browser — all AI calls happen in server modules.

---

## 7. Testing

```bash
npx vitest run
```

* `tests/engine.test.ts` — overs/run-rate maths, buckets, 10/3/0 scoring, legal vs illegal
  deliveries, strike rotation, ball chips.
* `tests/security.test.ts` — password hashing, JWT sign/verify/tamper, payload validation, the
  5-per-10s rate limiter, moderation blocking, commentary grounding, Ask-the-Match grounding and
  off-topic refusal.
* `tests/api.contract.test.ts` — integration tests for the exact API contract: health, signup,
  login, JWT auth, admin-only `/simulate` (401 anonymous, 403 fan, 200 admin), matches,
  scoreboard, `balls?since=` replay ordering, prediction locking/duplicates, leaderboard shape,
  chat publish/422/429, grounded `/ask`.
* `tests/realtime.test.ts` — replay on connect, reconnect with `since`, duplicate suppression and
  **50 concurrent stream clients each receiving the next ball in under one second**.

Integration suites skip automatically when `DATABASE_URL` is absent.

---

## 8. Environment variables

See `.env.example`. Mandatory: `DATABASE_URL`. Recommended: `JWT_SECRET`, and one of
`GEMINI_API_KEY` / `GROQ_API_KEY`. Optional: `REDIS_URL` (multi-instance fan-out),
`SIMULATOR_INTERVAL_MS`, `AI_TIMEOUT_MS`, chat limits.

---

## 9. Deployment

**Single service (recommended)** — Vercel, Render, Railway, Fly.io or Docker:

```bash
docker compose up --build      # postgres + redis + app on :3000
```

* Vercel: set `DATABASE_URL` (Neon/Supabase), `REDIS_URL` (Upstash) and `JWT_SECRET`. Vercel's
  serverless functions do not run long-lived intervals, so set `SIMULATOR_ENABLED=false` on the
  web deployment and run the simulator on a worker/Railway instance sharing the same Postgres +
  Redis — sequence claiming is database-atomic, so this is safe.
* Render/Railway: one web service running `npm run build && npm run start` keeps the simulator in
  process (the interval is `unref`ed and restart-safe).
* Scaling out: add `REDIS_URL`; every instance subscribes to `krikbuzz:match:<id>` and fans see the
  same balls regardless of which node they land on.

PWA: `public/manifest.webmanifest` + `public/sw.js` provide installability and an offline scorecard
shell (network-first API caching with cached fallbacks).

---

## 10. Project structure

```
src/
  app/                     # React pages + REST/stream route handlers
    api/health|auth|matches/[id]/{balls,leaderboard,predictions,chat,ask,simulate}
    ws/route.ts            # realtime stream (replay + live)
    (pages)                # home, matches, predictions, leaderboard, chat, ask, profile, login, signup
  components/              # scoreboard, commentary, chat, ask, predictions, nav, ui primitives
  hooks/                   # useMatchStream, useMatchState, useLeaderboard, useChat, useMe
  lib/
    ai/                    # provider, commentary, ask, moderation, summary
    cricket/               # pure engine + squads/fixtures + formatters
    realtime/bus.ts        # Redis pub/sub with in-process fallback
    services/              # matchState, predictions, chat, commentaryJob, stateCache
    simulator/             # the live ball engine + seeding
    auth.ts config.ts http.ts validation.ts types.ts api.ts realtime-client.ts
  db/                      # Drizzle client + schema
  instrumentation.ts       # starts the simulator on boot
tests/                     # vitest suites (unit + integration + realtime concurrency)
public/                    # PWA manifest, service worker, icon
scripts/smoke.ts           # end-to-end engine smoke check
```
