/**
 * Central, environment-variable driven configuration.
 * Nothing secret is ever exposed to the browser: these values are only read
 * from server-side modules (route handlers, simulator, AI clients).
 */
function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  redisUrl: process.env.REDIS_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "",
  jwtSecret: process.env.JWT_SECRET ?? "krikbuzz-live-development-secret",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  bcryptRounds: num(process.env.BCRYPT_ROUNDS, 10),
  /** cadence of the live ball simulator (ms). Must be <= 3000 per spec. */
  ballIntervalMs: num(process.env.SIMULATOR_INTERVAL_MS, 3000),
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== "false",
  ai: {
    provider: (process.env.AI_PROVIDER ?? "auto").toLowerCase(),
    geminiKey: process.env.GEMINI_API_KEY ?? "",
    geminiModel: process.env.GEMINI_MODEL ?? "gemini-2.0-flash",
    groqKey: process.env.GROQ_API_KEY ?? "",
    groqModel: process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile",
    timeoutMs: num(process.env.AI_TIMEOUT_MS, 6000),
    commentaryEnabled: process.env.AI_COMMENTARY_ENABLED !== "false",
    moderationEnabled: process.env.AI_MODERATION_ENABLED !== "false",
  },
  chat: {
    maxMessages: num(process.env.CHAT_MAX_MESSAGES, 5),
    windowMs: num(process.env.CHAT_WINDOW_MS, 10_000),
    maxLength: num(process.env.CHAT_MAX_LENGTH, 280),
  },
} as const;

export type AppConfig = typeof config;

/** Which AI backend is actually usable right now. */
export function resolveAiProvider(): "gemini" | "groq" | "none" {
  const forced = config.ai.provider;
  if (forced === "gemini" && config.ai.geminiKey) return "gemini";
  if (forced === "groq" && config.ai.groqKey) return "groq";
  if (forced === "none") return "none";
  if (config.ai.geminiKey) return "gemini";
  if (config.ai.groqKey) return "groq";
  return "none";
}

export const publicRuntimeInfo = {
  aiProvider: resolveAiProvider(),
  redis: Boolean(config.redisUrl),
  simulator: config.simulatorEnabled,
};
