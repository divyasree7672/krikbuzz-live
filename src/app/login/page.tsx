"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, Radio, ShieldAlert } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { Button, Panel } from "@/components/ui";

export default function LoginPage() {
  const { login } = useAuth();
  const { push } = useToast();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const user = await login(username, password);
      push({ tone: "success", title: `Welcome back, ${user.username}`, description: `Signed in as ${user.role}` });
      router.push(user.role === "admin" ? "/profile" : "/");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed";
      setError(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-5 pt-4 lg:grid-cols-2">
      <Panel className="p-6">
        <h1 className="font-display text-2xl font-black tracking-tight text-slate-50">Log in</h1>
        <p className="mt-1 text-sm text-slate-400">Predict overs, chat with fans and track your rank.</p>

        <form className="mt-5 space-y-3" onSubmit={onSubmit}>
          <div>
            <label htmlFor="username" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Username or email
            </label>
            <input
              id="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
              className="w-full rounded-xl border border-slate-500/25 bg-navy-950/70 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-pitch-500/60 focus:outline-none"
              placeholder="demo_fan"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              className="w-full rounded-xl border border-slate-500/25 bg-navy-950/70 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-pitch-500/60 focus:outline-none"
              placeholder="••••••••"
            />
          </div>

          {error ? (
            <p className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-950/50 px-3 py-2 text-xs text-red-200" role="alert">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {error}
            </p>
          ) : null}

          <Button type="submit" className="w-full" loading={pending}>
            <LogIn className="h-4 w-4" aria-hidden /> Log in
          </Button>
        </form>

        <p className="mt-4 text-xs text-slate-400">
          New to Krikbuzz?{" "}
          <Link href="/signup" className="font-semibold text-pitch-400 hover:text-pitch-300">
            Create a free account
          </Link>
        </p>
      </Panel>

      <Panel className="p-6">
        <h2 className="font-display flex items-center gap-2 text-sm font-bold text-slate-100">
          <Radio className="h-4 w-4 text-pitch-400" aria-hidden /> Demo accounts
        </h2>
        <div className="mt-3 space-y-2 text-xs">
          <div className="rounded-lg border border-slate-500/12 bg-navy-900/60 p-3">
            <p className="font-semibold text-slate-100">Fan</p>
            <p className="tabular mt-1 text-slate-400">demo_fan / krikbuzz123</p>
          </div>
          <div className="rounded-lg border border-sky-400/25 bg-sky-500/8 p-3">
            <p className="font-semibold text-sky-200">Admin</p>
            <p className="tabular mt-1 text-sky-100/80">admin / admin1234</p>
            <p className="mt-1 text-[11px] text-sky-200/70">Unlocks POST /api/matches/demo/simulate</p>
          </div>
        </div>
        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Passwords are hashed with scrypt (salted, constant-time compare) and sessions are stateless JWTs stored in your
          browser. Roles are verified on every request — a fan token always receives 403 from admin endpoints.
        </p>
      </Panel>
    </div>
  );
}
