"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Brain, Mic, MicOff, Send, Sparkles } from "lucide-react";

import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button, EmptyState, Panel, SectionTitle, Skeleton, cx } from "@/components/ui";

const SUGGESTIONS = [
  "Who is the top scorer?",
  "How many wickets have fallen?",
  "What is the current run rate?",
  "Who is batting right now?",
  "Who is bowling now?",
  "What happened in the last over?",
  "How many runs did the team score?",
  "How many sixes have been hit?",
];

type Turn = { question: string; answer: string; at: string; provider: "ai" | "grounded" };

export function AskPanel({ matchId }: { matchId: string }) {
  const { user } = useAuth();
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const ask = useMutation({
    mutationFn: (value: string) => api.ask(matchId, value),
    onSuccess: (result, value) => {
      setTurns((current) => [
        { question: value, answer: result.answer, at: new Date().toLocaleTimeString(), provider: "ai" as const },
        ...current,
      ].slice(0, 12));
    },
  });

  const submit = (value?: string) => {
    const text = (value ?? question).trim();
    if (!text) return;
    setQuestion("");
    ask.mutate(text);
  };

  const toggleVoice = () => {
    type SpeechRecognitionLike = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      start: () => void;
      stop: () => void;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((event: { error: string }) => void) | null;
      onend: (() => void) | null;
    };
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceError("Voice input is not supported in this browser — type your question instead.");
      return;
    }
    if (listening) return;
    setVoiceError(null);
    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setQuestion(transcript);
        submit(transcript);
      }
    };
    recognition.onerror = (event) => {
      setVoiceError(`Voice input error: ${event.error}`);
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognition.start();
    setListening(true);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel className="p-4 lg:col-span-2">
        <SectionTitle
          icon={<Brain className="h-4 w-4" aria-hidden />}
          title="Ask the Match"
          subtitle="Grounded in PostgreSQL — the model only ever sees verified match facts"
        />

        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label htmlFor="ask-input" className="sr-only">
            Your question about the match
          </label>
          <input
            id="ask-input"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="e.g. Who is the top scorer right now?"
            maxLength={500}
            className="min-w-0 flex-1 rounded-xl border border-slate-500/25 bg-navy-950/70 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-pitch-500/60 focus:outline-none"
          />
          <Button type="button" variant="outline" onClick={toggleVoice} aria-pressed={listening} title="Ask with your voice">
            {listening ? <Mic className="h-4 w-4 animate-pulse text-red-400" aria-hidden /> : <MicOff className="h-4 w-4" aria-hidden />}
            <span className="hidden sm:inline">{listening ? "Listening…" : "Voice"}</span>
          </Button>
          <Button type="submit" loading={ask.isPending} disabled={question.trim().length < 2}>
            <Send className="h-4 w-4" aria-hidden /> Ask
          </Button>
        </form>

        {voiceError ? <p className="mt-2 text-[11px] text-amber-300">{voiceError}</p> : null}

        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => submit(suggestion)}
              className="rounded-full border border-slate-500/25 bg-navy-900/60 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-pitch-500/50 hover:text-pitch-200"
            >
              {suggestion}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          {ask.isPending ? (
            <div className="space-y-2 rounded-xl border border-slate-500/12 bg-navy-900/60 p-3">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-4/5" />
            </div>
          ) : null}

          {turns.length === 0 && !ask.isPending ? (
            <EmptyState
              icon={<Sparkles className="h-6 w-6" aria-hidden />}
              title="Ask anything about this match"
              description="Scores, top scorers, wickets, run rate, the current batters and bowler, the last over, the chase — answers come straight from the match database."
            />
          ) : (
            turns.map((turn, index) => (
              <article key={`${turn.at}-${index}`} className="space-y-2 animate-[slide-up_0.3s_ease]">
                <p className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm border border-pitch-500/35 bg-pitch-500/10 px-3 py-2 text-sm text-slate-100">
                  {turn.question}
                </p>
                <div className="mr-auto max-w-[92%] rounded-xl rounded-bl-sm border border-slate-500/15 bg-navy-900/70 px-3 py-2">
                  <p className="text-sm leading-relaxed text-slate-100">{turn.answer}</p>
                  <p className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-500">
                    <Sparkles className="h-3 w-3 text-pitch-400" aria-hidden />
                    Grounded answer • {turn.at}
                    {user ? ` • for ${user.username}` : ""}
                  </p>
                </div>
              </article>
            ))
          )}
        </div>
      </Panel>

      <Panel className="p-4">
        <SectionTitle icon={<Sparkles className="h-4 w-4" aria-hidden />} title="How grounding works" />
        <ol className="space-y-2.5 text-xs text-slate-300">
          {[
            "Your question hits POST /api/matches/:id/ask.",
            "The backend runs SQL aggregates: top scorers, wickets, run rate, current batters, bowler figures, last over.",
            "Those verified facts are injected into the prompt — the model is forbidden from adding anything else.",
            "If a fact is missing, the answer says the data is unavailable instead of guessing.",
            "Without an AI key, a deterministic template answers from the same facts, so the feature never breaks.",
          ].map((step, index) => (
            <li key={index} className={cx("flex gap-2.5 rounded-lg border border-slate-500/12 bg-navy-900/60 p-2.5")}>
              <span className="tabular grid h-5 w-5 shrink-0 place-items-center rounded-md bg-pitch-500/20 text-[10px] font-bold text-pitch-300">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
