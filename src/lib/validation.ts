import { z } from "zod";

export const signupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(20, "Username must be at most 20 characters")
    .regex(/^[a-zA-Z0-9_.-]+$/, "Username may only contain letters, numbers, dot, dash and underscore"),
  email: z.string().trim().email("A valid email is required").max(120),
  password: z.string().min(6, "Password must be at least 6 characters").max(72),
  role: z.enum(["fan", "admin"]).optional(),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(4),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(["0-5", "6-10", "11+"]),
});

export const chatSchema = z.object({
  text: z.string().trim().min(1, "Message cannot be empty").max(280, "Message must be under 280 characters"),
});

export const askSchema = z.object({
  question: z.string().trim().min(2, "Ask a question about the match").max(500),
});

export const simulateSchema = z.object({
  deliveries: z.coerce.number().int().min(1).max(60).optional(),
  reset: z.boolean().optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PredictionInput = z.infer<typeof predictionSchema>;
export type ChatInput = z.infer<typeof chatSchema>;
export type AskInput = z.infer<typeof askSchema>;

/**
 * Sliding-window rate limiter: `max` events per `windowMs` per key.
 * Exported so the chat endpoint and the tests share one implementation.
 */
export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  check(key: string): { allowed: boolean; remaining: number; retryAfterMs: number } {
    const now = this.now();
    const windowStart = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > windowStart);
    if (recent.length >= this.max) {
      const retryAfterMs = Math.max(0, (recent[0] ?? now) + this.windowMs - now);
      this.hits.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterMs };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, remaining: this.max - recent.length, retryAfterMs: 0 };
  }

  reset(key?: string) {
    if (key) this.hits.delete(key);
    else this.hits.clear();
  }

  /** Periodic GC so a long-lived server does not accumulate stale keys. */
  sweep() {
    const windowStart = this.now() - this.windowMs;
    for (const [key, timestamps] of this.hits) {
      const recent = timestamps.filter((t) => t > windowStart);
      if (recent.length === 0) this.hits.delete(key);
      else this.hits.set(key, recent);
    }
  }
}
