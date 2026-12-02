import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Flame, QrCode, Target, Trophy } from "lucide-react";
import { flGet } from "@/lib/fanLeagueEngine";

/** Competition and tournament pages: a card for the competition's Fan League (only when it is published). */
export default function FanLeagueBanner({ tournamentId, className = "" }) {
  const { data } = useQuery({ queryKey: ["fl", "banner", tournamentId], queryFn: () => flGet(tournamentId), enabled: !!tournamentId, staleTime: 60000, retry: false });
  const l = data?.found ? data.league : null;
  if (!l || l.status !== "published") return null;
  const href = `/fan-league/${encodeURIComponent(l.slug)}`;
  const me = data.me;
  return (
    <section className={`overflow-hidden rounded-3xl border border-[#BFFE00]/30 bg-[radial-gradient(circle_at_90%_0%,rgba(191,254,0,.22),transparent_55%),linear-gradient(135deg,#10301C,#070B08)] p-5 text-white ${className}`}>
      <div className="flex flex-wrap items-center gap-4">
        {(l.logo_url || data.competition?.logo) ? <img src={l.logo_url || data.competition.logo} alt="" className="h-14 w-14 rounded-2xl bg-white object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#BFFE00] text-black"><Flame className="h-7 w-7" /></span>}
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Fan League</p>
          <h2 className="font-heading text-2xl leading-none sm:text-3xl">{l.name}</h2>
          <p className="mt-1 text-sm text-white/65">{me ? `You're in · ${me.points ?? 0} pts${me.rank ? ` · #${me.rank}` : ""}` : "Watch. Predict. Check in. Earn. Free to join with your SKOR account."}</p>
        </div>
        <div className="flex gap-4 text-center">{[["Fans", data.stats?.fans], ["Predictions", data.stats?.predictions]].map(([k, v]) => <div key={k}><p className="font-heading text-2xl leading-none">{v ?? 0}</p><p className="text-[10px] font-bold text-white/50">{k}</p></div>)}</div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={href} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black"><Target className="h-4 w-4" />{me ? "Predict & play" : "Join the Fan League"}</Link>
        <Link to={`${href}?tab=board`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-sm font-bold"><Trophy className="h-4 w-4" />Leaderboard</Link>
        {l.features?.attendance !== false && <Link to={`${href}/check-in`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-sm font-bold"><QrCode className="h-4 w-4" />Matchday check-in</Link>}
      </div>
    </section>
  );
}
