import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, MapPin, Radio, Search, ShieldCheck, Users } from "lucide-react";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import Footer from "@/components/layout/Footer";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import usePullToRefresh from "@/hooks/usePullToRefresh";
import { usePageMeta } from "@/hooks/usePageMeta";
import { listCompetitionRegistry } from "@/lib/competitionRegistry";
import { normalizeCompetitionStatus } from "@/lib/competitionLifecycle";
import { SPORT_ENGINES } from "@/data/sportEngines";
import { publicPlayerPath } from "@/lib/publicEntityRoutes";

const statusMeta = {
  Live: { eyebrow: "LIVE NOW", copy: "Follow scores, fixtures and standings as they happen.", icon: Radio },
  Open: { eyebrow: "OPEN", copy: "Registration is open or the next season is getting ready.", icon: CalendarDays },
  Completed: { eyebrow: "COMPLETED", copy: "Final results, champions, records and official reports.", icon: ShieldCheck },
};
const low = (v) => String(v || "").trim().toLowerCase();
const engineFor = (sport) => SPORT_ENGINES.find((e) => e.dbSports.includes(low(sport) || "football"));
const tournamentHref = (item) => (item.kind === "competition" ? `/competition/${item.slug || item.id}` : low(item.sport) === "athletics" ? `/athletics?id=${item.id}` : low(item.sport) === "basketball" ? `/basketball?id=${item.id}` : `/tournament?id=${item.id}`);
const LEAD = { basketball: ["ppg", "PPG"], "basketball-3x3": ["ppg", "PPG"], volleyball: ["points", "Pts"], "beach-volleyball": ["points", "Pts"], tennis: ["wins", "Wins"], "table-tennis": ["wins", "Wins"], badminton: ["wins", "Wins"], squash: ["wins", "Wins"], athletics: ["mark", "Mark"] };

function SportSpotlight({ engine }) {
  const { data: ov } = useQuery({ queryKey: ["sport-overview", engine.slug], staleTime: 120000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_overview", { p_sports: engine.dbSports }); return error ? null : data; } });
  const lead = LEAD[engine.slug];
  const { data: leaders = [] } = useQuery({ queryKey: ["sport-leaders", engine.slug], enabled: !!lead, staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_leaders", { p_sport: engine.dbSports[0], p_limit: 5 }); return error ? [] : data || []; } });
  return (
    <section className="mt-6 grid gap-4 rounded-[2rem] border border-[#BFFE00]/25 bg-[#BFFE00]/[.04] p-5 lg:grid-cols-[1.1fr_1fr_1fr]">
      <div>
        <p className="text-[11px] font-black uppercase tracking-[.2em] text-[#BFFE00]">{engine.icon} {engine.name} on SKOR</p>
        <p className="mt-2 text-sm leading-6 text-white/70">{engine.tagline}</p>
        <div className="mt-4 grid grid-cols-3 gap-2">{[["competitions", "Comps"], ["matches", "Matches"], ["players", "Players"]].map(([k, l]) => <div key={k} className="rounded-xl bg-black/30 p-3"><p className="font-heading text-2xl text-white">{Number(ov?.[k] || 0).toLocaleString()}</p><p className="text-[10px] uppercase tracking-widest text-white/45">{l}</p></div>)}</div>
        <Link to={`/sports/${engine.slug}`} className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black">About {engine.name} on SKOR <ArrowRight className="h-4 w-4" /></Link>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-black uppercase tracking-widest text-white/50">{lead ? (engine.slug === "athletics" ? "Best marks" : "Leaders") : "Upcoming"}</p>
        <ul className="mt-2 divide-y divide-white/5 text-sm">
          {lead ? leaders.map((r, i) => <li key={i} className="flex items-center justify-between gap-2 py-2"><span className="min-w-0 truncate">{r.profile_id ? <Link to={publicPlayerPath(r)} className="font-bold hover:text-[#BFFE00]">{r.name}</Link> : <b>{r.name}</b>}<span className="text-white/40"> · {engine.slug === "athletics" ? r.discipline : r.team || ""}</span></span><span className="shrink-0 font-heading text-lg text-[#BFFE00]">{r[lead[0]]}</span></li>)
            : (ov?.upcoming || []).slice(0, 5).map((m) => <li key={m.id} className="py-2"><Link to={`/matches/${encodeURIComponent(m.id)}`} className="block truncate hover:text-[#BFFE00]">{m.home_team_name} v {m.away_team_name}<span className="text-white/40"> · {m.match_date}</span></Link></li>)}
          {lead && !leaders.length && <li className="py-2 text-white/40">Leaders appear once results are recorded.</li>}
        </ul>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-black uppercase tracking-widest text-white/50">Latest results</p>
        <ul className="mt-2 divide-y divide-white/5 text-sm">
          {(ov?.results || []).slice(0, 5).map((m) => <li key={m.id} className="py-2"><Link to={`/matches/${encodeURIComponent(m.id)}`} className="block truncate hover:text-[#BFFE00]">{m.home_team_name} <b className="text-[#BFFE00]">{m.home_score}–{m.away_score}</b> {m.away_team_name}</Link></li>)}
          {!(ov?.results || []).length && <li className="py-2 text-white/40">No results yet.</li>}
        </ul>
      </div>
    </section>
  );
}

/** /discover: African sport by sport. */
export default function Discover() {
  usePageMeta({
    title: "Discover African sport | Live matches, competitions and players by sport | SKOR Africa",
    description: "Discover live matches, competitions, leaders and results across football, basketball, volleyball, tennis, table tennis, badminton, squash, athletics and more on SKOR Africa.",
    url: "https://skor.africa/discover",
  });
  const [search, setSearch] = useState("");
  const [sport, setSport] = useState("all");
  const [statusFilter, setStatusFilter] = useState("Live");
  const { data: summary = [] } = useQuery({ queryKey: ["sports-summary"], staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sports_summary"); return error ? [] : data || []; } });
  const { data: registryCompetitions = [] } = useQuery({ queryKey: ["competition-registry-discovery"], queryFn: listCompetitionRegistry });
  const { data: tournaments = [], isLoading, refetch } = useQuery({ queryKey: ["discover-tournaments"], queryFn: () => skor.entities.Tournament.filter({ is_public: true }, "-created_date", 80) });
  const { data: competitions = [] } = useQuery({ queryKey: ["discover-competitions"], queryFn: () => skor.entities.Competition.filter({ is_public: true }, "-created_date", 30) });
  const { data: allSeasons = [] } = useQuery({ queryKey: ["discover-seasons"], queryFn: () => skor.entities.Season.list("-created_at", 120), enabled: competitions.length > 0 });
  const { data: singleMatches = [] } = useQuery({ queryKey: ["discover-single-matches"], queryFn: () => skor.entities.SingleMatchEvent.filter({ is_public: true }, "-kickoff_datetime", 60) });
  const { data: live = [] } = useQuery({
    queryKey: ["discover-live"], refetchInterval: 30000,
    queryFn: async () => { const { data } = await supabase.from("matches").select("id,home_team_name,away_team_name,home_score,away_score,status,sport,tournament_id,match_period").in("status", ["Live", "Half Time", "In Progress", "live"]).order("updated_at", { ascending: false }).limit(16); return data || []; },
  });
  usePullToRefresh(() => refetch());

  const tSport = useMemo(() => new Map(tournaments.map((t) => [t.id, t.sport])), [tournaments]);
  const computeCompStatus = (comp) => {
    const statuses = allSeasons.filter((s) => s.competition_id === comp.id).map((s) => normalizeCompetitionStatus(s.status));
    if (statuses.includes("Live")) return "Live";
    if (statuses.includes("Open")) return "Open";
    if (statuses.length > 0 && statuses.every((s) => s === "Completed")) return "Completed";
    return normalizeCompetitionStatus(comp.status, comp.is_public === false ? "Draft" : "Open");
  };
  const catalogue = useMemo(() => {
    const registryIds = new Set(registryCompetitions.map((x) => x.source_id || x.id));
    return [
      ...registryCompetitions.map((c) => ({ ...c, kind: "competition", lifecycle: normalizeCompetitionStatus(c.status, "Open") })),
      ...competitions.filter((c) => !registryIds.has(c.id)).map((c) => ({ ...c, kind: "competition", lifecycle: computeCompStatus(c) })),
      ...tournaments.map((t) => ({ ...t, kind: "tournament", lifecycle: normalizeCompetitionStatus(t.status) })),
    ].filter((x) => x.lifecycle !== "Draft");
  }, [registryCompetitions, competitions, tournaments, allSeasons]);
  const engine = SPORT_ENGINES.find((e) => e.slug === sport);
  const inSport = (s) => !engine || engine.dbSports.includes(low(s) || "football");
  const filtered = catalogue.filter((item) => {
    const hay = [item.name, item.location_city, item.location_state, item.country, item.sport].filter(Boolean).join(" ").toLowerCase();
    return (!search || hay.includes(search.toLowerCase())) && inSport(item.sport) && (statusFilter === "all" || item.lifecycle === statusFilter);
  });
  const counts = Object.fromEntries(["Live", "Open", "Completed"].map((s) => [s, catalogue.filter((x) => x.lifecycle === s && inSport(x.sport)).length]));
  const liveShown = live.filter((m) => inSport(m.sport || tSport.get(m.tournament_id)));
  const chipCount = (e) => summary.filter((r) => e.dbSports.includes(r.sport)).reduce((n, r) => n + (Number(r.competitions) || 0), 0);
  const singles = singleMatches.filter((m) => !["cancelled", "draft"].includes(m.status) && inSport(m.sport) && (!search || [m.event_name, m.home_team_name, m.away_team_name, m.venue_city].join(" ").toLowerCase().includes(search.toLowerCase()))).slice(0, 9);

  return (
    <div className="min-h-screen bg-[#080b0d] text-white">
      <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6"><CommercialSponsorSlot placementKey="discover_inline" /></div>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <header className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[#11161d] p-6 sm:p-10">
          <div className="pointer-events-none absolute inset-y-0 right-0 w-2/3 bg-[radial-gradient(circle_at_center,rgba(191,254,0,.16),transparent_65%)]" />
          <div className="relative max-w-3xl">
            <p className="text-xs font-black tracking-[.22em] text-[#BFFE00]">DISCOVER AFRICAN SPORT</p>
            <h1 className="mt-3 font-heading text-4xl uppercase sm:text-6xl">Every sport. Every level. Live.</h1>
            <p className="mt-3 text-white/60">Live matches, competitions, leaders and results from football pitches, courts, tables and tracks across the continent.</p>
            <label className="mt-6 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-4"><Search className="h-4 w-4 text-white/40" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search competitions, teams or cities" className="min-h-12 w-full bg-transparent text-base outline-none" /></label>
          </div>
        </header>

        <nav aria-label="Sports" className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" onClick={() => setSport("all")} className={`shrink-0 rounded-2xl border px-4 py-2.5 text-sm font-black ${sport === "all" ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/10 bg-white/[.03] text-white/75"}`}>All sports</button>
          {SPORT_ENGINES.map((e) => { const n = chipCount(e); return <button key={e.slug} type="button" onClick={() => setSport(e.slug)} className={`shrink-0 rounded-2xl border px-4 py-2.5 text-sm font-bold ${sport === e.slug ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/10 bg-white/[.03] text-white/75"}`}>{e.icon} {e.name}{n ? <span className={`ml-1.5 text-xs ${sport === e.slug ? "text-black/60" : "text-white/40"}`}>{n}</span> : null}</button>; })}
        </nav>

        {engine && <SportSpotlight engine={engine} />}

        {liveShown.length > 0 && (
          <section className="mt-8" aria-label="Live now">
            <div className="mb-3 flex items-center gap-2"><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" /></span><h2 className="font-heading text-2xl uppercase">Live now</h2></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {liveShown.map((m) => { const e = engineFor(m.sport || tSport.get(m.tournament_id)); return (
                <Link key={m.id} to={`/matches/${encodeURIComponent(m.id)}`} className="rounded-2xl border border-white/10 bg-[#11161d] p-4 hover:border-[#BFFE00]/40">
                  <p className="flex justify-between text-[11px] font-bold uppercase tracking-wider text-white/45"><span>{e ? `${e.icon} ${e.name}` : "Match"}</span><span className="text-red-300">{m.status}</span></p>
                  <p className="mt-2 flex items-center justify-between gap-2 text-sm font-bold"><span className="truncate">{m.home_team_name}</span><span className="font-heading text-xl text-[#BFFE00]">{m.home_score ?? 0}</span></p>
                  <p className="flex items-center justify-between gap-2 text-sm font-bold"><span className="truncate">{m.away_team_name}</span><span className="font-heading text-xl text-[#BFFE00]">{m.away_score ?? 0}</span></p>
                </Link>
              ); })}
            </div>
          </section>
        )}

        <section className="mt-8" aria-label="Competitions">
          <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="font-heading text-3xl uppercase">Competitions{engine ? `: ${engine.name}` : ""}</h2>
            <div className="flex gap-1.5 rounded-2xl border border-white/10 bg-white/[.025] p-1.5">{["Live", "Open", "Completed", "all"].map((s) => <button key={s} type="button" onClick={() => setStatusFilter(s)} className={`rounded-xl px-3 py-2 text-xs font-black ${statusFilter === s ? "bg-white text-black" : "text-white/55"}`}>{s === "all" ? "All" : `${s} ${counts[s] ?? ""}`}</button>)}</div>
          </div>
          {statusFilter !== "all" && <p className="mt-2 text-sm text-white/45">{statusMeta[statusFilter].copy}</p>}
          {isLoading ? <div className="grid place-items-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-4 border-white/10 border-t-[#BFFE00]" /></div> : filtered.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-white/10 p-8 text-center text-white/50">No competitions here yet.{engine ? <> <Link to={`/sports/${engine.slug}`} className="text-[#BFFE00] underline">See how {engine.name} works on SKOR</Link> or <Link to="/create/competition" className="text-[#BFFE00] underline">start one</Link>.</> : null}</div>
          ) : (
            <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((t) => { const e = engineFor(t.sport); return (
                <Link key={`${t.kind}-${t.id}`} to={tournamentHref(t)} className="group overflow-hidden rounded-2xl border border-white/10 bg-[#11161d] transition hover:-translate-y-1 hover:border-[#BFFE00]/35">
                  <div className="h-1 bg-[#BFFE00]" />
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="grid h-12 w-12 place-items-center overflow-hidden rounded-xl bg-white">{t.logo_url ? <img src={t.logo_url} alt="" className="h-full w-full object-contain" /> : <span className="text-2xl">{e?.icon || "🏆"}</span>}</div>
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-widest ${t.lifecycle === "Live" ? "bg-red-500/15 text-red-300" : t.lifecycle === "Open" ? "bg-sky-400/15 text-sky-300" : "bg-white/10 text-white/55"}`}>{t.lifecycle}</span>
                    </div>
                    <h3 className="mt-4 font-heading text-2xl leading-tight transition-colors group-hover:text-[#BFFE00]">{t.name}</h3>
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-white/45">{(t.location_city || t.location_state) && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{[t.location_city, t.location_state].filter(Boolean).join(", ")}</span>}{t.max_teams && <span className="flex items-center gap-1"><Users className="h-3 w-3" />{t.max_teams} entries</span>}</div>
                    <div className="mt-5 flex items-center justify-between border-t border-white/8 pt-4"><span className="text-xs text-white/50">{e ? `${e.icon} ${e.name}` : t.sport || "Sport"}{t.tournament_type ? ` · ${t.tournament_type}` : ""}</span><span className="flex items-center gap-1 text-xs font-black text-[#BFFE00]">Open <ArrowRight className="h-3.5 w-3.5" /></span></div>
                  </div>
                </Link>
              ); })}
            </div>
          )}
        </section>

        {singles.length > 0 && (
          <section className="mt-10" aria-label="Single matches">
            <h2 className="font-heading text-2xl uppercase">Friendlies and one-off events</h2>
            <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">{singles.map((m) => <Link key={m.id} to={`/match/${m.event_slug || m.id}`} className="rounded-2xl border border-white/10 bg-[#11161d] p-4 hover:border-[#BFFE00]/40"><p className="flex justify-between text-xs text-white/45"><span>{m.sport || "Sport"}</span><span className="uppercase text-[#BFFE00]">{m.status || "upcoming"}</span></p><p className="mt-2 font-heading text-lg">{m.home_team_name} vs {m.away_team_name}</p><p className="mt-1 text-xs text-white/45">{m.kickoff_datetime ? new Date(m.kickoff_datetime).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "Kick-off to be announced"}{m.venue_city ? ` · ${m.venue_city}` : ""}</p></Link>)}</div>
          </section>
        )}

        <section className="mt-12 rounded-[2rem] border border-white/10 bg-[#11161d] p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black tracking-[.2em] text-[#BFFE00]">SPORT ENGINES</p><h2 className="mt-1 font-heading text-3xl uppercase">Run any of these on SKOR</h2></div><Link to="/sports" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-sm font-bold">All sports <ArrowRight className="h-4 w-4" /></Link></div>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{SPORT_ENGINES.map((e) => <Link key={e.slug} to={`/sports/${e.slug}`} className="rounded-2xl border border-white/10 p-3 text-sm font-bold hover:border-[#BFFE00]/40"><span className="text-2xl">{e.icon}</span><span className="mt-1 block">{e.name}</span></Link>)}</div>
        </section>
      </div>
      <Footer />
    </div>
  );
}
