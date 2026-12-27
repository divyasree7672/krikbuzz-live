"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Crown, Lock, Medal, Target, XCircle } from "lucide-react";

import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { Button, EmptyState, Panel, SectionTitle, Skeleton, cx } from "@/components/ui";
import { bucketForRuns } from "@/lib/cricket/engine";
import type { LeaderboardRow, MatchStateDTO, PredictionDTO } from "@/lib/types";

const BUCKET_META = [
  { value: "0-5", label: "0 – 5 runs", hint: "Tight over", icon: Lock },
  { value: "6-10", label: "6 – 10 runs", hint: "Par over", icon: Target },
  { value: "11+", label: "11+ runs", hint: "Big over", icon: Crown },
] as const;

export function PredictionPanel({ matchId, state }: { matchId: string; state?: MatchStateDTO }) {
  const { user } = useAuth();
  const { push } = useToast();
  const client = useQueryClient();
  const [bucket, setBucket] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const nextOver = state?.nextOverForPrediction ?? null;
  const innings = state?.innings.inningsNumber ?? 1;
  const locked = state?.predictionLocked || nextOver === null;
  const overInProgress = state?.currentOver.length ? state.currentOver[state.currentOver.length - 1].over : null;

  const mine = useQuery({
    queryKey: ["my-predictions", matchId, user?.id],
    queryFn: () => api.myPredictions(matchId),
    enabled: Boolean(user),
    staleTime: 4000,
  });

  const alreadyPredicted = useMemo(
    () => mine.data?.predictions.find((prediction) => prediction.over === nextOver && prediction.innings === innings) ?? null,
    [mine.data, nextOver, innings],
  );

  useEffect(() => {
    if (alreadyPredicted) setBucket(alreadyPredicted.bucket);
    else setBucket(null);
  }, [alreadyPredicted, nextOver]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!bucket || nextOver === null) throw new Error("Pick a bucket first");
      return api.predict(matchId, { innings, over: nextOver, bucket });
    },
    onSuccess: (result) => {
      setMessage({ tone: "success", text: `Locked in: over ${nextOver} will produce ${result.prediction.bucket} runs. Good luck!` });
      push({ tone: "success", title: "Prediction saved", description: `Over ${nextOver} • ${bucket}` });
      void client.invalidateQueries({ queryKey: ["my-predictions", matchId] });
      void client.invalidateQueries({ queryKey: ["leaderboard", matchId] });
    },
    onError: (error) => {
      const text = error instanceof ApiError ? error.message : (error as Error).message;
      setMessage({ tone: "error", text });
      push({ tone: "error", title: "Prediction rejected", description: text });
    },
  });

  if (!user) {
    return (
      <Panel className="p-4">
        <SectionTitle icon={<Target className="h-4 w-4" aria-hidden />} title="Predict the next over" />
        <EmptyState
          icon={<Target className="h-6 w-6" aria-hidden />}
          title="Log in to play"
          description="Predictions, the leaderboard and fan chat all need a free Krikbuzz account."
          action={
            <div className="flex gap-2">
              <Link href="/login">
                <Button size="sm">Log in</Button>
              </Link>
              <Link href="/signup">
                <Button size="sm" variant="outline">
                  Sign up
                </Button>
              </Link>
            </div>
          }
        />
      </Panel>
    );
  }

  return (
    <Panel className="p-4">
      <SectionTitle
        icon={<Target className="h-4 w-4" aria-hidden />}
        title="Predict the next over"
        subtitle={
          nextOver !== null
            ? `Innings ${innings} • over ${nextOver} • exact bucket = 10 pts, adjacent = 3 pts`
            : "Predictions reopen when the next over is ready"
        }
        action={
          overInProgress !== null && locked ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/10 px-2 py-1 text-[10px] font-semibold text-amber-200">
              <Lock className="h-3 w-3" aria-hidden /> Over {overInProgress} in play
            </span>
          ) : null
        }
      />

      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Runs in the next over">
        {BUCKET_META.map((option) => {
          const selected = bucket === option.value;
          const disabled = locked || Boolean(alreadyPredicted);
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => setBucket(option.value)}
              className={cx(
                "rounded-xl border px-3 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
                selected
                  ? "border-pitch-400/70 bg-pitch-500/15 shadow-lg shadow-pitch-600/20"
                  : "border-slate-500/20 bg-navy-900/60 hover:border-pitch-500/45",
              )}
            >
              <span className="tabular font-display block text-lg font-extrabold text-slate-50">{option.label}</span>
              <span className="mt-0.5 block text-[11px] text-slate-400">{option.hint}</span>
              {alreadyPredicted && alreadyPredicted.status === "scored" ? (
                <span className="mt-2 block text-[11px] font-semibold text-pitch-300">
                  Actual {alreadyPredicted.actualRuns} runs ({alreadyPredicted.actualBucket}) • +{alreadyPredicted.points} pts
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          onClick={() => submit.mutate()}
          loading={submit.isPending}
          disabled={locked || Boolean(alreadyPredicted) || !bucket}
        >
          {alreadyPredicted ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Target className="h-4 w-4" aria-hidden />}
          {alreadyPredicted ? "Prediction locked in" : locked ? "Predictions locked" : "Lock my prediction"}
        </Button>
        <span className="text-[11px] text-slate-500">
          One prediction per over per fan — enforced by a UNIQUE constraint in PostgreSQL.
        </span>
      </div>

      {message ? (
        <p
          className={cx(
            "mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
            message.tone === "success" ? "border-pitch-500/35 bg-pitch-500/10 text-pitch-200" : "border-red-500/35 bg-red-950/50 text-red-200",
          )}
          role="status"
        >
          {message.tone === "success" ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
          {message.text}
        </p>
      ) : null}

      <div className="mt-4">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Your recent predictions</p>
        {mine.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        ) : (mine.data?.predictions.length ?? 0) === 0 ? (
          <p className="text-xs text-slate-500">No predictions yet — pick a bucket above before the next over starts.</p>
        ) : (
          <ul className="scroll-slim max-h-52 space-y-1.5 overflow-y-auto pr-1">
            {(mine.data?.predictions ?? []).map((prediction: PredictionDTO) => (
              <li
                key={prediction.id}
                className="flex items-center gap-2 rounded-lg border border-slate-500/12 bg-navy-900/60 px-3 py-2 text-xs"
              >
                <span className="tabular font-semibold text-slate-200">
                  Inn {prediction.innings} • Ov {prediction.over}
                </span>
                <span className="rounded-md bg-navy-800 px-1.5 py-0.5 font-semibold text-slate-300">{prediction.bucket}</span>
                <span className="ml-auto flex items-center gap-2">
                  {prediction.status === "scored" ? (
                    <>
                      <span className="tabular text-slate-400">
                        actual {prediction.actualRuns} ({prediction.actualBucket})
                      </span>
                      <span
                        className={cx(
                          "tabular rounded-md px-1.5 py-0.5 font-bold",
                          prediction.points === 10
                            ? "bg-pitch-500/20 text-pitch-300"
                            : prediction.points > 0
                              ? "bg-sky-500/20 text-sky-200"
                              : "bg-red-500/15 text-red-300",
                        )}
                      >
                        +{prediction.points}
                      </span>
                    </>
                  ) : (
                    <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 font-semibold text-amber-200">pending</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

export function LeaderboardTable({ rows, loading, currentUserId }: { rows: LeaderboardRow[]; loading?: boolean; currentUserId?: string }) {
  if (loading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3, 4].map((key) => (
          <Skeleton key={key} className="h-12" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Medal className="h-6 w-6" aria-hidden />}
        title="No predictions yet"
        description="The leaderboard fills up as soon as fans predict their first over and the simulator scores it."
        action={
          <Link href="/predictions">
            <Button size="sm">Make a prediction</Button>
          </Link>
        }
      />
    );
  }
  return (
    <div className="overflow-hidden rounded-xl border border-slate-500/12">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Prediction leaderboard</caption>
        <thead className="bg-navy-900/80 text-[10px] uppercase tracking-wider text-slate-400">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">Rank</th>
            <th scope="col" className="px-3 py-2 font-semibold">Fan</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">Points</th>
            <th scope="col" className="hidden px-2 py-2 text-right font-semibold sm:table-cell">Correct</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">Accuracy</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-500/10">
          {rows.map((row) => (
            <tr
              key={row.userId}
              className={cx(
                "transition",
                row.userId === currentUserId ? "bg-pitch-500/12" : row.rank <= 3 ? "bg-navy-900/70" : "bg-navy-900/35",
              )}
            >
              <th scope="row" className="px-3 py-2.5">
                <span
                  className={cx(
                    "tabular inline-grid h-7 w-7 place-items-center rounded-lg text-xs font-bold",
                    row.rank === 1
                      ? "bg-gold-400/25 text-gold-400"
                      : row.rank === 2
                        ? "bg-slate-300/20 text-slate-200"
                        : row.rank === 3
                          ? "bg-amber-700/30 text-amber-300"
                          : "bg-navy-800 text-slate-400",
                  )}
                >
                  {row.rank}
                </span>
              </th>
              <td className="px-3 py-2.5">
                <span className="flex items-center gap-2 font-medium text-slate-100">
                  {row.username}
                  {row.userId === currentUserId ? (
                    <span className="rounded-full bg-pitch-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-pitch-300">
                      you
                    </span>
                  ) : null}
                </span>
              </td>
              <td className="tabular px-2 py-2.5 text-right font-bold text-pitch-300">{row.totalPoints}</td>
              <td className="tabular hidden px-2 py-2.5 text-right text-slate-300 sm:table-cell">
                {row.correctPredictions}/{row.totalPredictions}
              </td>
              <td className="px-2 py-2.5">
                <span className="flex items-center justify-end gap-2">
                  <span className="h-1.5 w-14 overflow-hidden rounded-full bg-navy-800" aria-hidden>
                    <span className="block h-full rounded-full bg-pitch-500" style={{ width: `${Math.min(100, row.accuracy)}%` }} />
                  </span>
                  <span className="tabular w-11 text-right text-xs text-slate-300">{row.accuracy}%</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { bucketForRuns };
