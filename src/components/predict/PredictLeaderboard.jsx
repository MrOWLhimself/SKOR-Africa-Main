import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Crown, Loader2 } from "lucide-react";
import { getLeaderboard } from "@/lib/predictions";

const PERIODS = [["week", "This week"], ["month", "This month"], ["season", "Season"], ["all", "All time"]];

/** Ranked table. Pass tournamentId for one competition, leagueId for a private league. */
export default function PredictLeaderboard({ tournamentId = null, leagueId = null, title = "Leaderboard", compact = false }) {
  const [period, setPeriod] = useState("week");
  const { data, isLoading, error } = useQuery({ queryKey: ["predict-leaderboard", tournamentId, leagueId, period], queryFn: () => getLeaderboard({ tournamentId, leagueId, period, limit: compact ? 10 : 50 }), staleTime: 30000 });
  const rows = data?.rows || [];
  return (
    <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 text-white sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-black"><Crown className="h-5 w-5 text-[#BFFE00]" />{title}</h3>
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-white/[.04] p-1">{PERIODS.map(([k, l]) => <button key={k} type="button" onClick={() => setPeriod(k)} className={`min-h-9 shrink-0 rounded-lg px-3 text-xs font-black ${period === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}>{l}</button>)}</div>
      </div>
      {data?.me && <div className="mb-3 flex items-center justify-between rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.07] px-4 py-3 text-sm"><span className="font-black">You · #{data.me.rank}</span><span className="tabular-nums text-white/70">{data.me.points} pts · {data.me.accuracy}% correct · {data.me.exact} exact</span></div>}
      {isLoading ? <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin text-[#BFFE00]" />
        : error ? <p className="py-6 text-center text-sm text-white/55">{error.message}</p>
        : rows.length === 0 ? <p className="py-8 text-center text-sm text-white/55">No scored predictions in this period yet.</p>
        : (
          <ol className="divide-y divide-white/5">
            {rows.map((r) => (
              <li key={`${r.rank}-${r.name}-${r.points}`} className={`grid grid-cols-[2.25rem_1fr_auto] items-center gap-3 py-2.5 ${r.me ? "text-[#BFFE00]" : ""}`}>
                <span className={`grid h-8 w-8 place-items-center rounded-full text-xs font-black ${r.rank === 1 ? "bg-[#BFFE00] text-black" : r.rank <= 3 ? "bg-white/15" : "bg-white/[.05] text-white/60"}`}>{r.rank}</span>
                <span className="min-w-0"><span className="block truncate text-sm font-bold">{r.name}{r.me ? " (you)" : ""}</span><span className="text-[11px] text-white/45">{r.picks} picks · {r.accuracy}% correct · {r.exact} exact</span></span>
                <span className="text-right text-lg font-black tabular-nums">{r.points}<span className="ml-1 text-[10px] font-bold text-white/40">pts</span></span>
              </li>
            ))}
          </ol>
        )}
      {data?.players > rows.length && <p className="mt-3 text-center text-[11px] text-white/40">{data.players} players ranked</p>}
    </section>
  );
}
