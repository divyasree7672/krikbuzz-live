"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert, UserPlus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { Button, Panel } from "@/components/ui";

export default function SignupPage() {
  const { signup } = useAuth();
  const { push } = useToast();
  const router = useRouter();
  const [form, setForm] = useState({ username: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const strength = (() => {
    const value = form.password;
    if (value.length === 0) return { label: "—", tone: "bg-slate-600" };
    let score = 0;
    if (value.length >= 6) score += 1;
    if (value.length >= 10) score += 1;
    if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
    if (/\d/.test(value)) score += 1;
    if (/[^\w\s]/.test(value)) score += 1;
    const labels = ["Too weak", "Weak", "Fair", "Good", "Strong", "Excellent"];
    const tones = ["bg-red-500", "bg-red-400", "bg-amber-400", "bg-lime-400", "bg-pitch-500", "bg-pitch-400"];
    return { label: labels[score], tone: tones[score], score };
  })();

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (form.password !== form.confirm) {
      setError("Passwords do not match");
      return;
    }
    setPending(true);
    try {
      const user = await signup(form.username.trim(), form.email.trim(), form.password);
      push({ tone: "success", title: `Welcome to Krikbuzz Live, ${user.username}!`, description: "Your fan account is ready." });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signup failed");
    } finally {
      setPending(false);
    }
  }

  const field = "w-full rounded-xl border border-slate-500/25 bg-navy-950/70 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-pitch-500/60 focus:outline-none";

  return (
    <div className="mx-auto max-w-md pt-4">
      <Panel className="p-6">
        <h1 className="font-display text-2xl font-black tracking-tight text-slate-50">Create your fan account</h1>
        <p className="mt-1 text-sm text-slate-400">Free, instant, and required for predictions and chat.</p>

        <form className="mt-5 space-y-3" onSubmit={onSubmit}>
          <div>
            <label htmlFor="username" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Username
            </label>
            <input
              id="username"
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              required
              minLength={3}
              maxLength={20}
              autoComplete="username"
              className={field}
              placeholder="coverdrive_king"
            />
          </div>
          <div>
            <label htmlFor="email" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              required
              autoComplete="email"
              className={field}
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              required
              minLength={6}
              autoComplete="new-password"
              className={field}
              placeholder="At least 6 characters"
            />
            <div className="mt-2 flex items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-navy-800">
                <span className={`block h-full rounded-full transition-all ${strength.tone}`} style={{ width: `${((strength.score ?? 0) / 5) * 100}%` }} />
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{strength.label}</span>
            </div>
          </div>
          <div>
            <label htmlFor="confirm" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Confirm password
            </label>
            <input
              id="confirm"
              type="password"
              value={form.confirm}
              onChange={(event) => setForm({ ...form, confirm: event.target.value })}
              required
              autoComplete="new-password"
              className={field}
              placeholder="Repeat password"
            />
          </div>

          {error ? (
            <p className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-950/50 px-3 py-2 text-xs text-red-200" role="alert">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {error}
            </p>
          ) : null}

          <Button type="submit" className="w-full" loading={pending}>
            <UserPlus className="h-4 w-4" aria-hidden /> Sign up
          </Button>
        </form>

        <p className="mt-4 text-xs text-slate-400">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-pitch-400 hover:text-pitch-300">
            Log in
          </Link>
        </p>
      </Panel>
    </div>
  );
}
