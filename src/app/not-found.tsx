import Link from "next/link";
import { Compass, Radio } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg pt-10 text-center">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-pitch-500/15 text-pitch-300">
        <Compass className="h-7 w-7" aria-hidden />
      </span>
      <h1 className="font-display mt-4 text-2xl font-black tracking-tight text-slate-50">No match on this pitch</h1>
      <p className="mt-2 text-sm text-slate-400">
        The page you requested does not exist. The live demo match, however, is always bowling.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-xl bg-pitch-500 px-4 py-2 text-sm font-semibold text-navy-950 transition hover:bg-pitch-400"
        >
          <Radio className="h-4 w-4" aria-hidden /> Back to the live match
        </Link>
        <Link
          href="/matches"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-500/35 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-pitch-500/60 hover:text-pitch-300"
        >
          All matches
        </Link>
      </div>
    </div>
  );
}
