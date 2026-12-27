"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  Bot,
  Crown,
  Gauge,
  LogOut,
  Radio,
  Shield,
  Sparkles,
  Target,
  User as UserIcon,
  Zap,
} from "lucide-react";

import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useMe, useMatchStream } from "@/hooks/useMatchStream";
import { requestNotificationPermission } from "@/components/providers";
import { useToast } from "@/components/toast";
import { Avatar, Button, EmptyState, Panel, SectionTitle, StatTile, cx } from "@/components/ui";
import { DEMO_MATCH_ID } from "@/lib/cricket/teams";

export default function ProfilePage() {
  const { user, isAdmin, logout } = useAuth();
  const { push } = useToast();
  const me = useMe(Boolean(user));
  const stream = useMatchStream(DEMO_MATCH_ID);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported" | null>(null);

  const simulate = useMutation({
    mutationFn: (deliveries: number) => api.simulate(DEMO_MATCH_ID, deliveries),
    onSuccess: (result) => {
      push({
        tone: "success",
        title: `Bowled ${result.deliveries ?? result.bowledSequences.length} deliveries`,
        description: `Sequences ${result.bowledSequences[0]}–${result.lastSeq} committed and broadcast.`,
      });
    },
    onError: (error) => {
      push({ tone: "error", title: "Simulator rejected the request", description: (error as Error).message });
    },
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          icon={<UserIcon className="h-6 w-6" aria-hidden />}
          title="You are not logged in"
          description="Log in to see your prediction stats, chat history and profile."
          action={
            <div className="flex gap-2">
              <Link href="/login">
                <Button size="sm">Log in</Button>
              </Link>
              <Link href="/signup">
                <Button size="sm" variant="outline">
                  Create account
                </Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const stats = me.data?.predictionStats;
  const platform = me.data?.platform;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-black tracking-tight text-slate-50 sm:text-3xl">Profile</h1>
        <p className="mt-1 text-sm text-slate-400">Your Krikbuzz Live account, prediction record and platform diagnostics.</p>
      </header>

      <Panel className="flex flex-wrap items-center gap-4 p-5">
        <Avatar name={user.username} color={user.avatarColor} size={64} />
        <div className="min-w-0 flex-1">
          <p className="font-display flex items-center gap-2 text-xl font-extrabold text-slate-50">
            {user.username}
            <span
              className={cx(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                isAdmin ? "bg-sky-500/20 text-sky-300" : "bg-pitch-500/20 text-pitch-300",
              )}
            >
              {isAdmin ? <Shield className="h-3 w-3" aria-hidden /> : <Crown className="h-3 w-3" aria-hidden />}
              {user.role}
            </span>
          </p>
          <p className="text-xs text-slate-400">{user.email}</p>
          <p className="text-[11px] text-slate-500">Member since {new Date(user.createdAt).toLocaleDateString()}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const result = await requestNotificationPermission();
              setPermission(result);
              push({
                tone: result === "granted" ? "success" : "info",
                title: result === "granted" ? "Wicket notifications enabled" : "Notifications not granted",
                description: result === "granted" ? "You'll get a push every time a wicket falls." : undefined,
              });
            }}
          >
            <Bell className="h-4 w-4" aria-hidden /> {permission === "granted" ? "Notifications on" : "Wicket alerts"}
          </Button>
          <Button variant="danger" size="sm" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" aria-hidden /> Log out
          </Button>
        </div>
      </Panel>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Total points" value={stats?.totalPoints ?? 0} accent />
        <StatTile label="Correct calls" value={`${stats?.correctPredictions ?? 0}/${stats?.totalPredictions ?? 0}`} />
        <StatTile label="Accuracy" value={`${stats?.accuracy ?? 0}%`} hint="exact bucket hits" />
        <StatTile label="Pending" value={stats?.pendingPredictions ?? 0} hint="waiting to be scored" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel className="p-4">
          <SectionTitle icon={<Target className="h-4 w-4" aria-hidden />} title="Recent predictions" />
          {(me.data?.recentPredictions?.length ?? 0) === 0 ? (
            <p className="text-xs text-slate-500">
              No predictions yet.{" "}
              <Link href="/predictions" className="font-semibold text-pitch-400 hover:text-pitch-300">
                Predict the next over →
              </Link>
            </p>
          ) : (
            <ul className="space-y-1.5">
              {(me.data?.recentPredictions ?? []).map((prediction) => (
                <li key={prediction.id} className="flex items-center gap-2 rounded-lg border border-slate-500/12 bg-navy-900/60 px-3 py-2 text-xs">
                  <span className="tabular font-semibold text-slate-200">
                    Inn {prediction.innings} • Ov {prediction.over}
                  </span>
                  <span className="rounded-md bg-navy-800 px-1.5 py-0.5 text-slate-300">{prediction.bucket}</span>
                  <span className="ml-auto tabular text-slate-400">
                    {prediction.status === "scored" ? `actual ${prediction.actualRuns} (${prediction.actualBucket})` : "pending"}
                  </span>
                  <span
                    className={cx(
                      "tabular rounded-md px-1.5 py-0.5 font-bold",
                      prediction.points === 10 ? "bg-pitch-500/20 text-pitch-300" : prediction.points > 0 ? "bg-sky-500/20 text-sky-200" : "bg-red-500/15 text-red-300",
                    )}
                  >
                    +{prediction.points}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel className="p-4">
          <SectionTitle icon={<Activity className="h-4 w-4" aria-hidden />} title="Platform status" subtitle="Live diagnostics from the server" />
          <dl className="space-y-2 text-xs">
            {[
              { icon: Bot, label: "AI provider", value: platform?.aiProvider === "none" ? "fallback (no API key)" : platform?.aiProvider ?? "…" },
              { icon: Radio, label: "Realtime transport", value: platform?.realtime?.mode === "redis" ? "Redis pub/sub (multi-instance)" : "in-process bus (single instance)" },
              { icon: Zap, label: "Your stream", value: `${stream.status} • last seq #${stream.lastSeq}` },
              { icon: Gauge, label: "Simulator", value: platform?.simulator ? `${String(platform.simulator.running ? "running" : "idle")} @ ${String(platform.simulator.intervalMs)}ms` : "…" },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <div key={row.label} className="flex items-center gap-2 rounded-lg border border-slate-500/12 bg-navy-900/60 px-3 py-2">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-pitch-400" aria-hidden />
                  <dt className="font-semibold text-slate-300">{row.label}</dt>
                  <dd className="ml-auto text-right text-slate-400 capitalize">{row.value}</dd>
                </div>
              );
            })}
          </dl>
        </Panel>
      </div>

      <Panel className={cx("p-4", isAdmin ? "border-sky-400/35" : "")}>
        <SectionTitle
          icon={<Shield className="h-4 w-4" aria-hidden />}
          title="Admin controls"
          subtitle="POST /api/matches/demo/simulate — enforced server-side (403 for fans)"
        />
        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => simulate.mutate(1)} loading={simulate.isPending}>
              <Zap className="h-4 w-4" aria-hidden /> Bowl 1 delivery
            </Button>
            <Button size="sm" variant="outline" onClick={() => simulate.mutate(6)} loading={simulate.isPending}>
              Bowl a full over
            </Button>
            <span className="text-[11px] text-slate-500">
              The background simulator already bowls one delivery every 3 seconds; this endpoint is for manual control.
            </span>
          </div>
        ) : (
          <EmptyState
            icon={<Shield className="h-6 w-6" aria-hidden />}
            title="Admins only"
            description="Your role is checked on the server for every admin endpoint — hiding the button is not enough, so the API returns 403 for fan tokens."
          />
        )}
      </Panel>

      <Panel className="p-4">
        <SectionTitle icon={<Sparkles className="h-4 w-4" aria-hidden />} title="Recent chat activity" />
        {(me.data?.recentMessages?.length ?? 0) === 0 ? (
          <p className="text-xs text-slate-500">
            You have not posted yet.{" "}
            <Link href="/chat" className="font-semibold text-pitch-400 hover:text-pitch-300">
              Join the fan chat →
            </Link>
          </p>
        ) : (
          <ul className="space-y-1.5">
            {(me.data?.recentMessages ?? []).map((message) => (
              <li key={message.id} className="rounded-lg border border-slate-500/12 bg-navy-900/60 px-3 py-2 text-xs text-slate-300">
                <span className="tabular mr-2 text-[10px] text-slate-500">{new Date(message.createdAt).toLocaleString()}</span>
                {message.text}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
