import { config } from "@/lib/config";
import { complete } from "@/lib/ai/provider";

export type ModerationVerdict = {
  approved: boolean;
  category: "clean" | "abuse" | "hate" | "spam" | "sexual" | "violence" | "pii" | "offtopic";
  reason: string;
  source: "ai" | "fallback";
};

const MODERATION_SYSTEM = `You are the chat safety moderator for Krikbuzz Live, a live cricket fan chat.
Decide whether a fan message may be published.
Reject: abuse, hate speech, slurs, sexual content, threats, targeted harassment, doxxing/PII,
gambling or betting promotion, unrelated advertising, repeated spam or gibberish.
Allow: cricket opinions, excitement, player praise or criticism of performance, banter, questions.
Respond with STRICT JSON only: {"approved": true|false, "category": "clean|abuse|hate|spam|sexual|violence|pii|offtopic", "reason": "<max 12 words>"}`;

const BLOCKLIST = [
  "fuck",
  "fucking",
  "fucker",
  "shit",
  "bitch",
  "bastard",
  "asshole",
  "cunt",
  "dick",
  "rape",
  "rapist",
  "kill yourself",
  "kys",
  "terrorist",
  "nigger",
  "nigga",
  "faggot",
  "retard",
  "whore",
  "slut",
  "chutiya",
  "bhosdi",
  "madarchod",
  "randi",
  "gandu",
  "harami",
  "bet365",
  "betting site",
  "casino",
  "free money",
  "click here to win",
];

const SPAM_PATTERNS = [
  /(https?:\/\/\S+)/i,
  /(whatsapp|telegram|instagram|onlyfans)\s*(me|us)?\s*[:@]/i,
  /(buy|sell|promo|discount|coupon|winner|jackpot|lottery)\b.*\b(code|now|here|link)\b/i,
  /^(.)\1{7,}$/,
];

/** Deterministic guard that keeps chat safe even when no AI key is configured. */
export function fallbackModeration(text: string): ModerationVerdict {
  const normalised = text.toLowerCase().trim();
  if (normalised.length === 0) {
    return { approved: false, category: "spam", reason: "Message is empty", source: "fallback" };
  }
  for (const word of BLOCKLIST) {
    if (normalised.includes(word)) {
      return { approved: false, category: "abuse", reason: `Contains prohibited language`, source: "fallback" };
    }
  }
  for (const pattern of SPAM_PATTERNS) {
    if (pattern.test(normalised)) {
      return { approved: false, category: "spam", reason: "Links and promotions are not allowed", source: "fallback" };
    }
  }
  // gibberish detection: almost no vowels in a long message
  const letters = normalised.replace(/[^a-z]/g, "");
  if (letters.length > 14) {
    const vowels = letters.replace(/[^aeiou]/g, "").length;
    if (vowels / letters.length < 0.08) {
      return { approved: false, category: "spam", reason: "Message looks like gibberish", source: "fallback" };
    }
  }
  return { approved: true, category: "clean", reason: "Cricket chat message", source: "fallback" };
}

export async function moderateMessage(text: string): Promise<ModerationVerdict> {
  if (!config.ai.moderationEnabled) {
    return { approved: true, category: "clean", reason: "Moderation disabled", source: "fallback" };
  }
  const fallback = fallbackModeration(text);
  if (!fallback.approved) return fallback;

  try {
    const raw = await complete({
      system: MODERATION_SYSTEM,
      prompt: `Message: """${text.slice(0, 500)}"""`,
      maxTokens: 80,
      temperature: 0,
    });
    if (!raw) return fallback;
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]) as { approved?: boolean; category?: string; reason?: string };
    if (typeof parsed.approved !== "boolean") return fallback;
    return {
      approved: parsed.approved,
      category: (parsed.category as ModerationVerdict["category"]) ?? (parsed.approved ? "clean" : "abuse"),
      reason: parsed.approved ? "Approved by AI moderator" : String(parsed.reason ?? "Rejected by AI moderator").slice(0, 120),
      source: "ai",
    };
  } catch {
    // A failing AI service must never take the chat down.
    return fallback;
  }
}
