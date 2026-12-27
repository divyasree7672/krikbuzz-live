"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  BellOff,
  Home,
  LogIn,
  LogOut,
  MessagesSquare,
  Radio,
  Sparkles,
  Trophy,
  TrendingUp,
  User,
  UserPlus,
} from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useMatchStream } from "@/hooks/useMatchStream";
import { requestNotificationPermission } from "@/components/providers";
import { Avatar, Button, ConnectionPill, LiveBadge, cx } from "@/components/ui";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/matches", label: "Live Matches", icon: Radio },
  { href: "/predictions", label: "Predictions", icon: TrendingUp },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/chat", label: "Fan Chat", icon: MessagesSquare },
  { href: "/ask", label: "Ask the Match", icon: Sparkles },
  { href: "/profile", label: "Profile", icon: User },
] as const;

function Ticker() {
  const stream = useMatchStream(DEMO_MATCH_ID);
  const state = stream.state;
  const lastBall = stream.balls[stream.balls.length - 1] ?? state?.lastBalls[state.lastBalls.length - 1];
  const items = [
    state ? `${state.battingTeam} ${state.score.runs}/${state.score.wickets} (${state.score.overs})` : "Connecting to the live feed…",
    state ? `CRR ${state.score.runRate}` : "",
    state?.bowler ? `${state.bowler.name}: ${state.bowler.wickets}/${state.bowler.runs} (${state.bowler.overs})` : "",
    lastBall ? `Last ball: ${lastBall.wicket ? "WICKET" : lastBall.extraType ? lastBall.extraType : `${lastBall.runs} run${lastBall.runs === 1 ? "" : "s"}`}` : "",
    "Predict the next over and climb the Krikbuzz leaderboard",
  ].filter(Boolean);

  return (
    <div className="relative hidden overflow-hidden border-y border-slate-500/12 bg-navy-900/60 md:block">
      <div className="flex w-max animate-ticker gap-10 whitespace-nowrap py-1.5 text-[11px] text-slate-400">
        {[...items, ...items].map((item, index) => (
          <span key={index} className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-pitch-500" aria-hidden />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

function AuthButtons() {
  const { user, logout, isAdmin } = useAuth();
  const router = useRouter();
  const [notify, setNotify] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && typeof Notification !== "undefined") {
      setNotify(Notification.permission === "granted");
    }
  }, []);

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => router.push("/login")}>
          <LogIn className="h-4 w-4" aria-hidden /> Log in
        </Button>
        <Button size="sm" onClick={() => router.push("/signup")}>
          <UserPlus className="h-4 w-4" aria-hidden /> Sign up
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={async () => {
          const permission = await requestNotificationPermission();
          setNotify(permission === "granted");
        }}
        className="hidden rounded-lg border border-slate-500/25 p-2 text-slate-300 transition hover:border-pitch-500/50 hover:text-pitch-300 sm:block"
        aria-label={notify ? "Wicket notifications enabled" : "Enable wicket notifications"}
        title={notify ? "Wicket notifications on" : "Turn on wicket notifications"}
      >
        {notify ? <Bell className="h-4 w-4 text-pitch-400" aria-hidden /> : <BellOff className="h-4 w-4" aria-hidden />}
      </button>
      <Link href="/profile" className="flex items-center gap-2 rounded-xl border border-slate-500/20 bg-navy-900/70 py-1.5 pl-1.5 pr-3 transition hover:border-pitch-500/50">
        <Avatar name={user.username} color={user.avatarColor} size={28} />
        <span className="hidden text-left sm:block">
          <span className="block text-xs font-semibold text-slate-100">{user.username}</span>
          <span className="block text-[10px] uppercase tracking-wider text-slate-400">{isAdmin ? "Admin" : "Fan"}</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={() => void logout()}
        className="rounded-lg border border-slate-500/25 p-2 text-slate-300 transition hover:border-red-400/50 hover:text-red-300"
        aria-label="Log out"
        title="Log out"
      >
        <LogOut className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const stream = useMatchStream(DEMO_MATCH_ID);

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-pitch-500 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-navy-950"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-50 border-b border-slate-500/12 bg-navy-950/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Krikbuzz Live home">
            <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-pitch-500 to-pitch-700 shadow-lg shadow-pitch-600/30">
              <span className="h-4 w-4 rounded-full border-2 border-navy-950/80 bg-red-500/90" aria-hidden />
              <span className="absolute inset-0 rounded-xl ring-1 ring-inset ring-white/15" aria-hidden />
            </span>
            <span className="leading-none">
              <span className="font-display block text-lg font-extrabold tracking-tight text-slate-50">
                Krikbuzz<span className="text-pitch-400"> Live</span>
              </span>
              <span className="hidden text-[10px] uppercase tracking-[0.22em] text-slate-400 sm:block">
                Real-time cricket
              </span>
            </span>
          </Link>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <LiveBadge />
            <ConnectionPill status={stream.status} lastSeq={stream.lastSeq} />
            <AuthButtons />
          </div>
        </div>
        <Ticker />
        <nav className="mx-auto hidden max-w-7xl gap-1 px-4 pb-2 md:flex" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition",
                  active ? "bg-pitch-500/15 text-pitch-300 ring-1 ring-pitch-500/35" : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main id="main" className="mx-auto max-w-7xl px-4 pb-28 pt-5 md:pb-12">
        {children}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-500/15 bg-navy-950/95 backdrop-blur-xl md:hidden"
        aria-label="Mobile navigation"
      >
        <div className="scroll-slim flex overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-w-[74px] flex-1 flex-col items-center gap-1 px-2 py-2.5 text-[10px] font-semibold transition",
                  active ? "text-pitch-400" : "text-slate-400",
                )}
              >
                <Icon className="h-[18px] w-[18px]" aria-hidden />
                {item.label.split(" ")[0]}
              </Link>
            );
          })}
        </div>
      </nav>

      <footer className="mx-auto max-w-7xl px-4 pb-24 pt-6 text-center text-[11px] text-slate-500 md:pb-8">
        Krikbuzz Live • ball-by-ball simulation, WebSocket-style streaming, AI commentary &amp; grounded Ask the Match •
        demo match id <code className="text-slate-400">demo</code>
      </footer>
    </div>
  );
}
