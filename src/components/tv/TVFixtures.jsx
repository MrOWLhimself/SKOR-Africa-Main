import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, LayoutGrid, Search, Trophy } from "lucide-react";
import TVMatchCard from "./TVMatchCard";
import PublicKnockoutBracket from "@/components/tournament/PublicKnockoutBracket";
import { sortMatchesBySchedule } from "@/lib/constants";

const PAGE_SIZE = 12;
const completed = match => ["completed", "finished", "ended", "ft", "full_time"].includes(String(match?.status || "").trim().toLowerCase());
const roundLabel = match => match.round_name || `Round ${match.round_number || 1}`;
const roundNumber = label => Number(String(label).match(/\d+/)?.[0] || 9999);
const kickoff = match => new Date(`${match.match_date || "2999-12-31"}T${match.match_time || "00:00"}`).getTime();

function chooseCurrentRound(matches, rounds) {
  const now = Date.now();
  const next = sortMatchesBySchedule(matches.filter(match => !completed(match) && kickoff(match) >= now - 86400000))[0];
  if (next) return roundLabel(next);
  const last = [...matches].filter(completed).sort((a, b) => kickoff(b) - kickoff(a))[0];
  return last ? roundLabel(last) : rounds[0] || "All";
}

function Summary({ matches }) {
  const live = matches.filter(m => String(m.status).toLowerCase() === "live").length;
  const done = matches.filter(completed).length;
  const upcoming = matches.length - done - live;
  return <div className="grid grid-cols-3 gap-2">{[[live,"Live"],[upcoming,"Upcoming"],[done,"Played"]].map(([value,label],i)=><div key={label} className="rounded-2xl border border-white/10 bg-white/[.035] p-4"><div className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${i === 0 ? "bg-red-500" : "bg-[#BFFE00]"}`}/><strong className="text-2xl">{value}</strong></div><p className="mt-1 text-[9px] font-black uppercase tracking-[.16em] text-white/30">{label}</p></div>)}</div>;
}

export default function TVFixtures({ matches = [], initialFilter = "all" }) {
  const [matchFilter, setMatchFilter] = useState(["fixtures", "results"].includes(initialFilter) ? initialFilter : "all");
  const [stage, setStage] = useState("league");
  const [activeRound, setActiveRound] = useState("");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const leagueMatches = useMemo(() => matches.filter(m => String(m.stage || "").toLowerCase() !== "knockout" && !/(round of 16|round of 32|quarter|semi|final)/i.test(m.round_name || "")), [matches]);
  const knockoutMatches = useMemo(() => {
    const leagueIds = new Set(leagueMatches.map(match => match.id));
    return matches.filter(match => !leagueIds.has(match.id));
  }, [matches, leagueMatches]);
  const rounds = useMemo(() => [...new Set(leagueMatches.map(roundLabel))].sort((a,b) => roundNumber(a) - roundNumber(b) || a.localeCompare(b)), [leagueMatches]);
  useEffect(() => { if (!knockoutMatches.length) setStage('league'); else if (!leagueMatches.length) setStage('knockout'); }, [knockoutMatches.length, leagueMatches.length]);

  useEffect(() => { setMatchFilter(["fixtures", "results"].includes(initialFilter) ? initialFilter : "all"); }, [initialFilter]);
  useEffect(() => { if (!activeRound || !rounds.includes(activeRound)) setActiveRound(chooseCurrentRound(leagueMatches, rounds)); }, [activeRound, leagueMatches, rounds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortMatchesBySchedule(leagueMatches.filter(match => {
      if (activeRound && roundLabel(match) !== activeRound) return false;
      if (matchFilter === "fixtures" && completed(match)) return false;
      if (matchFilter === "results" && !completed(match)) return false;
      return !q || `${match.home_team_name || ""} ${match.away_team_name || ""} ${match.venue || ""}`.toLowerCase().includes(q);
    }));
  }, [leagueMatches, activeRound, matchFilter, query]);
  const visible = filtered.slice(0, visibleCount);
  const resetPage = setter => value => { setter(value); setVisibleCount(PAGE_SIZE); };

  return <div className="mx-auto max-w-6xl">
    <section className="mb-6 grid gap-4 lg:grid-cols-[1fr_380px] lg:items-end">
      <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Competition match centre</p><h2 className="mt-2 text-3xl font-black tracking-[-.035em] sm:text-4xl">Fixtures and results</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/40">Open one matchday at a time for a faster, cleaner view of the competition.</p></div>
      <Summary matches={matches}/>
    </section>

    <section className="sticky top-[7.4rem] z-20 mb-5 rounded-3xl border border-white/10 bg-[#101611]/95 p-3 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        {[...(leagueMatches.length ? [['league',leagueMatches.some(m=>/group/i.test(m.stage||''))?'Group matches':'League matches',LayoutGrid]] : []),...(knockoutMatches.length ? [['knockout','Knockout',Trophy]] : [])].map(([value,label,Icon]) => <button key={value} onClick={() => setStage(value)} className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-black ${stage === value ? "bg-[#BFFE00] text-[#071008]" : "bg-white/[.045] text-white/40"}`}><Icon className="h-3.5 w-3.5"/>{label}</button>)}
        <div className="ml-auto flex gap-2">{[["all","All"],["fixtures","Fixtures"],["results","Results"]].map(([value,label]) => <button key={value} onClick={() => resetPage(setMatchFilter)(value)} className={`rounded-lg px-3 py-2 text-[10px] font-black uppercase tracking-[.12em] ${matchFilter === value ? "text-[#BFFE00]" : "text-white/30"}`}>{label}</button>)}</div>
      </div>
      {stage === "league" && <div className="mt-3 grid gap-2 sm:grid-cols-[260px_1fr]">
        <label className="relative"><CalendarDays className="absolute left-3 top-3.5 h-4 w-4 text-[#BFFE00]"/><select value={activeRound} onChange={e => resetPage(setActiveRound)(e.target.value)} className="w-full appearance-none rounded-xl border border-white/10 bg-black/20 py-3 pl-10 pr-9 text-sm font-bold outline-none"><option value="">Select matchday</option>{rounds.map(round => <option key={round} value={round}>{round}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-white/30"/></label>
        <label className="relative"><Search className="absolute left-3 top-3.5 h-4 w-4 text-white/25"/><input value={query} onChange={e => resetPage(setQuery)(e.target.value)} placeholder="Search team or venue" className="w-full rounded-xl border border-white/10 bg-black/20 py-3 pl-10 pr-3 text-sm outline-none focus:border-[#BFFE00]/30"/></label>
      </div>}
    </section>

    {stage === "knockout" ? <PublicKnockoutBracket matches={knockoutMatches}/> : <>
      <div className="mb-3 flex items-center justify-between"><div><p className="text-xs font-black text-white/70">{activeRound || "Matches"}</p><p className="mt-1 text-[10px] uppercase tracking-[.14em] text-white/25">{filtered.length} match{filtered.length === 1 ? "" : "es"}</p></div></div>
      {visible.length ? <div className="grid gap-3 md:grid-cols-2">{visible.map(match => <TVMatchCard key={match.id} match={match} showScorers={false}/>)}</div> : <div className="rounded-3xl border border-dashed border-white/10 py-16 text-center"><CalendarDays className="mx-auto h-7 w-7 text-[#BFFE00]"/><h3 className="mt-4 font-black">No matches in this view</h3><p className="mt-2 text-sm text-white/40">Choose another matchday or status.</p></div>}
      {filtered.length > visible.length && <button onClick={() => setVisibleCount(n => n + PAGE_SIZE)} className="mt-5 w-full rounded-2xl border border-white/10 bg-white/[.035] py-3 text-sm font-black text-white/60">Show more matches</button>}
    </>}
  </div>;
}
