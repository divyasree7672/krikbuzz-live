import { config, resolveAiProvider } from "@/lib/config";

/**
 * Thin, provider-agnostic AI client.
 *
 *  - `gemini`  → Google Generative Language REST API
 *  - `groq`    → Groq chat-completions REST API (OpenAI compatible)
 *  - `none`    → no key configured: callers must use their deterministic
 *                fallbacks so the whole platform keeps working.
 *
 * Every call is wrapped in a timeout and returns `null` on failure: AI must
 * never break or delay the live match pipeline.
 */

export type AiCompletionOptions = {
  system: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
};

export async function complete(opts: AiCompletionOptions): Promise<string | null> {
  const provider = resolveAiProvider();
  if (provider === "none") return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.ai.timeoutMs);
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  try {
    if (provider === "gemini") return await callGemini(opts, controller.signal);
    return await callGroq(opts, controller.signal);
  } catch (error) {
    console.warn("[krikbuzz:ai] generation failed:", error instanceof Error ? error.message : error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(opts: AiCompletionOptions, signal: AbortSignal): Promise<string | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.ai.geminiModel}:generateContent?key=${encodeURIComponent(
    config.ai.geminiKey,
  )}`;
  const res = await fetch(url, {
    method: "POST",
    signal,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `${opts.system}\n\n${opts.prompt}` }] }],
      generationConfig: {
        temperature: opts.temperature ?? 0.7,
        maxOutputTokens: opts.maxTokens ?? 160,
      },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  return text.trim() || null;
}

async function callGroq(opts: AiCompletionOptions, signal: AbortSignal): Promise<string | null> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.ai.groqKey}`,
    },
    body: JSON.stringify({
      model: config.ai.groqModel,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 160,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error(`groq ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  return text.trim() || null;
}

export function aiAvailable(): boolean {
  return resolveAiProvider() !== "none";
}
