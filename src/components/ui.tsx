"use client";

import type { ReactNode } from "react";
import { Loader2, RefreshCcw, Wifi, WifiOff } from "lucide-react";

import type { StreamStatus } from "@/lib/realtime-client";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function LiveBadge({ label = "LIVE", pulse = true }: { label?: string; pulse?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/12 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-red-300"
      aria-label="Match is live"
    >
      <span className={cx("relative flex h-2 w-2", pulse && "animate-pulse-live")}>
        <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
      </span>
      {label}
    </span>
  );
}

export function Panel({
  children,
  className,
  as: Tag = "section",
  hover = false,
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
  hover?: boolean;
}) {
  return <Tag className={cx("panel", hover && "panel-hover", className)}>{children}</Tag>;
}

export function SectionTitle({
  icon,
  title,
  subtitle,
  action,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="flex items-center gap-2.5">
        {icon ? <span className="text-pitch-400">{icon}</span> : null}
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-slate-50 sm:text-lg">{title}</h2>
          {subtitle ? <p className="text-xs text-slate-400">{subtitle}</p> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div
      className={cx(
        "rounded-xl border px-3 py-2.5 transition",
        accent ? "border-pitch-500/45 bg-pitch-500/10" : "border-slate-500/15 bg-navy-900/70",
      )}
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <p className={cx("tabular mt-1 text-lg font-bold", accent ? "text-pitch-300" : "text-slate-50")}>{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton rounded-lg", className)} aria-hidden />;
}

export function ScoreboardSkeleton() {
  return (
    <div className="panel space-y-4 p-5">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-6 w-16 rounded-full" />
      </div>
      <Skeleton className="h-12 w-56" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-4/6" />
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-500/25 bg-navy-900/50 px-6 py-10 text-center">
      {icon ? <span className="text-slate-500">{icon}</span> : null}
      <div>
        <p className="text-sm font-semibold text-slate-200">{title}</p>
        {description ? <p className="mx-auto mt-1 max-w-sm text-xs text-slate-400">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      className="flex flex-col items-start gap-3 rounded-xl border border-red-500/30 bg-red-950/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <p className="text-sm text-red-200">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 px-3 py-1.5 text-xs font-semibold text-red-100 transition hover:bg-red-500/20"
        >
          <RefreshCcw className="h-3.5 w-3.5" aria-hidden /> Retry
        </button>
      ) : null}
    </div>
  );
}

export function Button({
  children,
  onClick,
  type = "button",
  variant = "primary",
  size = "md",
  disabled,
  loading,
  className,
  ...rest
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  variant?: "primary" | "ghost" | "outline" | "danger";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  loading?: boolean;
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "type" | "className">) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55";
  const variants = {
    primary: "bg-pitch-500 text-navy-950 shadow-lg shadow-pitch-600/25 hover:bg-pitch-400",
    ghost: "text-slate-300 hover:bg-white/8 hover:text-slate-50",
    outline: "border border-slate-500/35 text-slate-100 hover:border-pitch-500/60 hover:text-pitch-300",
    danger: "bg-red-500/90 text-white hover:bg-red-500",
  } as const;
  const sizes = { sm: "px-3 py-1.5 text-xs", md: "px-4 py-2 text-sm", lg: "px-5 py-2.5 text-sm" } as const;
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={cx(base, variants[variant], sizes[size], className)}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Avatar({ name, color, size = 36 }: { name: string; color?: string; size?: number }) {
  const initials = name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-display text-xs font-bold text-navy-950"
      style={{ width: size, height: size, background: color ?? "#22c55e" }}
      aria-hidden
    >
      {initials || "?"}
    </span>
  );
}

export function ConnectionPill({ status, lastSeq }: { status: StreamStatus; lastSeq: number }) {
  const live = status === "live" || status === "replaying";
  const label =
    status === "live"
      ? "Live stream"
      : status === "replaying"
        ? "Catching up"
        : status === "polling"
          ? "Polling"
          : status === "connecting"
            ? "Connecting"
            : status === "error"
              ? "Reconnecting"
              : "Offline";
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
        live
          ? "border-pitch-500/40 bg-pitch-500/10 text-pitch-300"
          : status === "polling"
            ? "border-amber-400/40 bg-amber-400/10 text-amber-200"
            : "border-slate-500/30 bg-navy-900/70 text-slate-400",
      )}
      title={`Last delivery seq #${lastSeq}`}
    >
      {live ? <Wifi className="h-3.5 w-3.5" aria-hidden /> : <WifiOff className="h-3.5 w-3.5" aria-hidden />}
      {label}
      <span className="tabular text-[10px] opacity-70">#{lastSeq}</span>
    </span>
  );
}

export function BallChip({ label, tone }: { label: string; tone: "wicket" | "six" | "four" | "extra" | "dot" | "run" }) {
  const tones = {
    wicket: "border-red-500/60 bg-red-500/20 text-red-200",
    six: "border-pitch-400/70 bg-pitch-500/25 text-pitch-200",
    four: "border-sky-400/60 bg-sky-500/20 text-sky-200",
    extra: "border-amber-400/50 bg-amber-400/15 text-amber-200",
    dot: "border-slate-500/30 bg-navy-900/80 text-slate-400",
    run: "border-slate-400/35 bg-navy-800/80 text-slate-200",
  } as const;
  return (
    <span
      className={cx(
        "tabular inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-2 text-xs font-bold animate-[pop_0.3s_ease]",
        tones[tone],
      )}
    >
      {label}
    </span>
  );
}

export function chipToneFor(label: string): "wicket" | "six" | "four" | "extra" | "dot" | "run" {
  if (label.startsWith("W") && label !== "Wd") return "wicket";
  if (label === "6") return "six";
  if (label === "4") return "four";
  if (label.startsWith("Wd") || label.startsWith("Nb") || label.startsWith("B") || label.startsWith("Lb")) return "extra";
  if (label === "0") return "dot";
  return "run";
}
