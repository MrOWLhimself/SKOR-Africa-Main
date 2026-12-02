import React, { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ArrowRight, Search, ShieldCheck, Users } from "lucide-react";
import { athleteStats, getLatestPotw, getPlayersDirectory, initials, SPORT_LABEL } from "@/lib/peopleDirectory";
import PotwCard from "@/components/people/PotwCard";

const PAGE_SIZE = 48;
const SORTS = {
  football: [["apps", "Most apps"], ["goals", "Top scorers"], ["assists", "Most assists"], ["motm", "Most MOTM"], ["name", "Name A–Z"]],
  other: [["apps", "Most matches"], ["competitions", "Most competitions"], ["motm", "Most MVP awards"], ["name", "Name A–Z"]],
};

function AthleteCard({ p, showSport }) {
  const link = p.profile_link ? `/athlete/${p.profile_link}` : null;
  const body = <div className="flex h-full flex-col rounded-2xl border border-white/8 bg-white/3 p-5 transition-all hover:border-[#BFFE00]/30 hover:bg-white/5">
    <div className="mb-4 flex items-start justify-between gap-2">
      <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-[#BFFE00]/20 bg-[#BFFE00]/10">
        {p.photo ? <img src={p.photo} alt={p.name} className="h-full w-full object-cover" loading="lazy" /> : <span className="font-heading text-2xl text-[#BFFE00]">{initials(p.name)}</span>}
      </div>
      {showSport && <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-bold text-white/50">{SPORT_LABEL(p.sport)}</span>}
    </div>
    <h3 className="mb-0.5 flex items-center gap-1 truncate font-heading text-xl text-white" title={p.name}>{p.name}{p.verified && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#BFFE00]" />}</h3>
    <p className="mb-1 truncate text-sm text-white/50">{p.position || SPORT_LABEL(p.sport)}{p.team_name ? ` · ${p.team_name}` : ""}</p>
    <p className="mb-4 truncate text-[11px] text-white/30">{p.competition}{p.competitions > 1 ? ` +${p.competitions - 1} more` : ""}</p>
    <div className="mb-4 grid grid-cols-3 gap-2 text-center">{athleteStats(p).map(([v, l]) => <div key={l} className="rounded-xl bg-white/5 p-2"><p className="font-heading text-lg text-white">{v}</p><p className="text-[9px] uppercase tracking-wider text-white/35">{l}</p></div>)}</div>
    <div className={`mt-auto rounded-md border py-2 text-center text-[11px] ${link ? "border-white/15 font-bold text-white" : "border-white/8 text-white/20"}`}>{link ? "View profile" : "No public profile yet"}</div>
  </div>;
  return link ? <Link to={link}>{body}</Link> : body;
}

/** Public athlete directory for every sport, built on the server (skor_players_directory). */
export default function Players() {
  const [params, setParams] = useSearchParams();
  const sport = params.get("sport") || "";
  const [query, setQuery] = useState(params.get("q") || "");
  const [search, setSearch] = useState(query);
  const [sort, setSort] = useState("apps");

  useEffect(() => { const t = setTimeout(() => setSearch(query.trim()), 300); return () => clearTimeout(t); }, [query]);
  const isFootball = sport === "" || sport === "football";
  const sorts = isFootball ? SORTS.football : SORTS.other;
  useEffect(() => { if (!sorts.some(([v]) => v === sort)) setSort("apps"); }, [sport]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirQ = useInfiniteQuery({
    queryKey: ["players-directory", sport, search, sort],
    queryFn: ({ pageParam }) => getPlayersDirectory({ sport, search, sort, limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => { const loaded = all.reduce((n, pg) => n + (pg?.rows?.length || 0), 0); return loaded < Number(last?.total || 0) && (last?.rows?.length || 0) > 0 ? loaded : undefined; },
    staleTime: 120000,
  });
  const potwQ = useQuery({ queryKey: ["latest-potw"], queryFn: () => getLatestPotw(null, 3), staleTime: 300000 });

  const first = dirQ.data?.pages?.[0];
  const rows = (dirQ.data?.pages || []).flatMap((pg) => pg?.rows || []);
  const total = Number(first?.total || 0);
  const sportsList = first?.sports || [];
  const allCount = sportsList.reduce((s, x) => s + Number(x.players || 0), 0);
  const setSport = (s) => { const next = new URLSearchParams(params); if (s) next.set("sport", s); else next.delete("sport"); setParams(next, { replace: true }); };
  const potw = potwQ.data || [];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:py-12">
      <section className="grid gap-7 rounded-[2rem] border border-white/10 bg-[radial-gradient(circle_at_85%_15%,rgba(191,254,0,.13),transparent_32%),rgba(255,255,255,.025)] p-6 sm:p-9 lg:grid-cols-[1fr_430px] lg:items-end">
        <div>
          <Badge className="mb-4 bg-primary text-primary-foreground">Athletes</Badge>
          <h1 className="font-heading text-5xl text-white sm:text-7xl">ATHLETE DIRECTORY</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-white/50">Every player and athlete registered in a SKOR competition, in every sport. Find them, follow their form and open their permanent SKOR profile.</p>
          <div className="mt-6 flex flex-wrap gap-3"><a href="#player-list" className="inline-flex items-center gap-2 rounded-xl bg-[#BFFE00] px-5 py-3 text-sm font-black text-black">Find an athlete <ArrowRight className="h-4 w-4" /></a><Link to="/rankings" className="rounded-xl border border-white/15 px-5 py-3 text-sm font-black text-white">Open rankings</Link><Link to="/referees" className="rounded-xl border border-white/15 px-5 py-3 text-sm font-black text-white">Match officials</Link></div>
        </div>
        {potw[0] ? <PotwCard potw={potw[0]} showCompetition /> : <div className="rounded-3xl border border-white/10 bg-black/30 p-6 text-sm text-white/40">The Player of the Week appears here when a competition publishes its Team of the Week.</div>}
      </section>

      {potw.length > 1 && <section><p className="mb-3 text-[10px] font-black uppercase tracking-[.18em] text-white/40">More players of the week</p><div className="grid gap-3 md:grid-cols-2">{potw.slice(1).map((x) => <PotwCard key={`${x.tournament_id}-${x.round_no}`} potw={x} showCompetition compact />)}</div></section>}

      <div id="player-list" className="scroll-mt-24 space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[["", "All sports", allCount], ...sportsList.map((s) => [s.sport, SPORT_LABEL(s.sport), s.players])].map(([v, l, n]) =>
            <button key={v || "all"} type="button" onClick={() => setSport(v)} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition-all ${sport === v ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/15 bg-white/5 text-white/60 hover:border-[#BFFE00]/40"}`}>{l}{n ? <span className="ml-1 opacity-60">{Number(n).toLocaleString()}</span> : null}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, team or competition..." className="border-white/15 bg-white/5 pl-9 text-white placeholder:text-white/30" />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="cursor-pointer rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-white/60 outline-none">
            {sorts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>

      <p className="text-sm text-white/35">{dirQ.isLoading ? "Loading athletes..." : `${total.toLocaleString()} athlete${total !== 1 ? "s" : ""}`}{search && ` matching "${search}"`}{sport && ` · ${SPORT_LABEL(sport)}`}</p>

      {dirQ.isLoading ? <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[#BFFE00]/30 border-t-[#BFFE00]" /></div>
        : dirQ.isError ? <div className="py-20 text-center text-white/40">Could not load athletes. Pull to refresh or try again.</div>
        : rows.length === 0 ? <div className="py-20 text-center"><Users className="mx-auto mb-4 h-12 w-12 text-white/20" /><p className="font-heading text-lg text-white/40">NO ATHLETES FOUND</p><p className="mt-2 text-sm text-white/25">Try another sport or search.</p></div>
        : <>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">{rows.map((p, i) => <AthleteCard key={p.profile_id || `${p.tournament_id}-${p.name}-${i}`} p={p} showSport={!sport} />)}</div>
          {dirQ.hasNextPage && <div className="flex justify-center pt-4"><button type="button" disabled={dirQ.isFetchingNextPage} onClick={() => dirQ.fetchNextPage()} className="rounded-2xl border border-white/15 bg-white/5 px-8 py-3 text-sm font-bold text-white/60 transition-all hover:border-[#BFFE00]/40 hover:text-white disabled:opacity-50">{dirQ.isFetchingNextPage ? "Loading..." : `Load more (${(total - rows.length).toLocaleString()} remaining)`}</button></div>}
        </>}
    </div>
  );
}
