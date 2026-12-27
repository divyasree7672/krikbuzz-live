import type { BallDTO } from "@/lib/types";

/** Chip label + tone for the "last six deliveries" strip. */
export function ballChip(ball: Pick<BallDTO, "wicket" | "extraType" | "runs" | "totalRuns">): {
  label: string;
  tone: "wicket" | "six" | "four" | "extra" | "dot" | "run";
} {
  if (ball.wicket) return { label: ball.extraType === "noball" ? "Nb+W" : "W", tone: "wicket" };
  if (ball.extraType === "wide") return { label: ball.totalRuns > 1 ? `Wd+${ball.totalRuns - 1}` : "Wd", tone: "extra" };
  if (ball.extraType === "noball") return { label: ball.runs > 0 ? `Nb+${ball.runs}` : "Nb", tone: "extra" };
  if (ball.extraType === "bye" || ball.extraType === "legbye")
    return { label: `${ball.extraType === "bye" ? "B" : "Lb"}${ball.totalRuns}`, tone: "extra" };
  if (ball.runs === 6) return { label: "6", tone: "six" };
  if (ball.runs === 4) return { label: "4", tone: "four" };
  if (ball.runs === 0) return { label: "0", tone: "dot" };
  return { label: String(ball.runs), tone: "run" };
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function clockTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function countdown(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diff)) return "";
  if (diff <= 0) return "Starting now";
  const hours = Math.floor(diff / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  if (hours >= 24) return `in ${Math.floor(hours / 24)}d ${hours % 24}h`;
  return hours > 0 ? `in ${hours}h ${minutes}m` : `in ${minutes}m`;
}
