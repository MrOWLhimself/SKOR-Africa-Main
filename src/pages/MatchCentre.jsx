import React, { useMemo, useState } from "react";
import { oneRowPerTeam } from "@/lib/standingsRows";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, Loader2, Radio, Search, Sparkles, Star, Trophy, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import usePersistentMatchClock from "@/hooks/usePersistentMatchClock";
import { getFanHome, getMatchReactions, reactToMatch, REACTIONS } from "@/lib/fanLeague";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";

// Live Centre: date strip, live games first, then every match of the day grouped by competition.
const FIELDS = "id,sport,tournament_id,competition_id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,venue,round_name,stage,group_name,home_penalty_score,away_penalty_score,match_minute,match_clock_second,match_clock_anchor_at,match_clock_running,match_period,man_of_match_name";
const LIVE = ["Live", "live", "In Progress", "in_progress", "Ongoing", "ongoing", "Half Time", "half time", "Halftime"];
const lagosDay = (offset = 0) => { const d = new Date(Date.now() + offset * 86400000); return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d); };
const isLive = (m) => LIVE.includes(m.status);
const isDone = (m) => /completed|finished|ended|full|^ft$/i.test(String(m.status || ""));
const initials = (s) => String(s || "?").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const hashColor = (s) => { let h = 0; for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 38%)`; };

function Crest({ team, name, size = 20 }) {
  const logo = team?.logo_url;
  return <span className="inline-grid shrink-0 place-items-center overflow-hidden rounded-md text-[8px] font-black text-white" style={{ width: size, height: size, background: logo ? "rgba(255,255,255,.08)" : team?.home_color || hashColor(name) }}>{logo ? <img src={logo} alt="" className="h-full w-full object-contain" /> : initials(name)}</span>;
}

function Minute({ match, className = "" }) {
  const clock = usePersistentMatchClock(match);
  const period = String(match.match_period || "").toUpperCase();
  const label = /half/i.test(match.status) || period.includes("HALF_TIME") ? "HT" : period.includes("PENALT") ? "PENS" : `${clock.minute}'`;
  return <span className={className}>{label}</span>;
}

function LiveCard({ m, teams, comp, onOpen }) {
  const clock = usePersistentMatchClock(m);
  const pct = Math.min(100, (clock.minute / 90) * 100);
  return (
    <button type="button" onClick={() => onOpen(m)} className="w-[272px] shrink-0 lg:w-auto rounded-[22px] border border-red-400/35 bg-[radial-gradient(circle_at_50%_0%,rgba(255,80,96,.28),transparent_60%),linear-gradient(180deg,#1A1012,#0D0A0B)] p-3.5 text-left">
      <div className="flex items-center justify-between text-[11px] text-white/55"><span className="truncate">{comp?.name || "Live"}{m.round_name ? ` · ${m.round_name}` : ""}</span><Minute match={m} className="shrink-0 rounded-full bg-red-500/20 px-2.5 py-0.5 font-black text-red-200" /></div>
      {[[m.home_team_id, m.home_team_name, m.home_score], [m.away_team_id, m.away_team_name, m.away_score]].map(([id, name, sc], i) => (
        <div key={i} className="mt-2 flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-2 text-sm font-bold"><Crest team={teams[id]} name={name} size={22} /><span className="truncate">{name}</span></span><b className="font-heading text-3xl leading-none">{sc ?? 0}</b></div>
      ))}
      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-red-500" style={{ width: `${pct}%` }} /></div>
    </button>
  );
}

function QuickSheet({ match, teams, comp, onClose }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: events = [] } = useQuery({
    queryKey: ["live-sheet-events", match.id], refetchInterval: 20000,
    queryFn: async () => { const { data } = await skor.supabase.from("match_events").select("id,event_type,minute,player_name,team_id,status,metadata").eq("match_id", match.id).order("minute", { ascending: false }).limit(40); return (data || []).filter((e) => !e.status || ["approved", "confirmed", "verified", "published"].includes(String(e.status).toLowerCase())); },
  });
  const { data: rx } = useQuery({ queryKey: ["match-reactions", match.id], queryFn: () => getMatchReactions(match.id), refetchInterval: 20000, retry: false });
  const key = events.filter((e) => ["goal", "penalty_goal", "own_goal", "red_card", "yellow_card"].includes(e.event_type)).slice(0, 6);
  const icon = { goal: "⚽", penalty_goal: "⚽", own_goal: "⚽", red_card: "🟥", yellow_card: "🟨" };
  const react = async (type) => {
    if (!user) { toast("Sign in to react"); return; }
    try { qc.setQueryData(["match-reactions", match.id], await reactToMatch(match.id, type)); } catch (e) { toast.error(e.message); }
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Live match" className="w-full max-w-lg rounded-t-[28px] border-t border-red-400/30 bg-[#101812] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/20" />
        <div className="flex items-center justify-between text-[11px] text-white/55"><span className="truncate">{comp?.name}{match.round_name ? ` · ${match.round_name}` : ""}</span><span className="flex items-center gap-2"><Minute match={match} className="rounded-full bg-red-500/20 px-2.5 py-0.5 font-black text-red-200" /><button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full bg-white/[.06]"><X className="h-4 w-4" /></button></span></div>
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
          <div className="min-w-0"><Crest team={teams[match.home_team_id]} name={match.home_team_name} size={46} /><p className="mt-1 truncate text-sm font-black">{match.home_team_name}</p></div>
          <p className="font-heading text-6xl leading-none">{match.home_score ?? 0}<span className="mx-1 text-white/25">:</span>{match.away_score ?? 0}</p>
          <div className="min-w-0"><Crest team={teams[match.away_team_id]} name={match.away_team_name} size={46} /><p className="mt-1 truncate text-sm font-black">{match.away_team_name}</p></div>
        </div>
        {key.length > 0 && (
          <div className="mt-3 rounded-2xl border border-white/10 bg-[#0D1310] px-3 py-1">
            {key.map((e) => <div key={e.id} className="flex items-center gap-2 border-b border-white/[.05] py-2 text-sm last:border-0"><b className="w-9 font-heading text-lg text-[#BFFE00]">{e.minute ?? ""}'</b>{icon[e.event_type]} <span className="truncate">{e.player_name || "Player"}{e.event_type === "own_goal" ? " (OG)" : ""}</span><span className="ml-auto truncate text-[11px] text-white/45">{e.team_id === match.home_team_id ? match.home_team_name : match.away_team_name}</span></div>)}
          </div>
        )}
        <div className="mt-3 grid grid-cols-6 gap-1 rounded-2xl bg-white/[.04] p-1.5">
          {REACTIONS.map(([type, ic]) => <button key={type} type="button" onClick={() => react(type)} className="flex min-h-12 flex-col items-center justify-center rounded-xl text-xl active:scale-90"><span>{ic}</span><span className="text-[9px] font-black text-white/50">{Number(rx?.counts?.[type] || 0)}</span></button>)}
        </div>
        <Link to={`/matches/${encodeURIComponent(match.id)}`} className="mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-[#BFFE00] text-sm font-black text-black">Open match →</Link>
      </div>
    </div>
  );
}

const SPORT_ICON = { football: "⚽", basketball: "🏀", volleyball: "🏐", handball: "🤾", futsal: "⚽", hockey: "🏑", tennis: "🎾", "table tennis": "🏓", badminton: "🏸", athletics: "🏃", rugby: "🏉", cricket: "🏏" };
const sportOf = (m, t) => String(m.sport || t?.sport || "football").toLowerCase();
const panel = "rounded-3xl border border-white/10 bg-[#0D1310]";

function MatchRow({ m, teams, myTeamIds, onOpen }) {
  const live = isLive(m), done = isDone(m), star = myTeamIds.has(m.home_team_id) || myTeamIds.has(m.away_team_id);
  const row = (
    <>
      <span className="w-12 shrink-0 text-[11px] font-black">{live ? <Minute match={m} className="text-red-300" /> : done ? <span className="text-white/45">FT</span> : <span className="text-white/60">{(m.match_time || "TBC").slice(0, 5)}</span>}</span>
      <span className="min-w-0 flex-1 space-y-1">
        {[[m.home_team_id, m.home_team_name, m.home_score, m.away_score], [m.away_team_id, m.away_team_name, m.away_score, m.home_score]].map(([id, name, sc, other], i) => (
          <span key={i} className={`flex items-center gap-2 text-[13px] font-bold ${done && Number(sc) < Number(other) ? "text-white/45" : ""}`}><Crest team={teams[id]} name={name} /><span className="truncate">{name}</span>{myTeamIds.has(id) && <Star className="h-3 w-3 shrink-0 fill-[#BFFE00] text-[#BFFE00]" />}</span>
        ))}
      </span>
      {m.venue && <span className="hidden max-w-[140px] truncate text-[11px] text-white/35 xl:block">{m.venue}</span>}
      {live || done ? (
        <span className="flex shrink-0 flex-col items-end font-heading text-xl leading-tight">
          <span className={live ? "text-white" : ""}>{m.home_score ?? 0}</span><span className={done && Number(m.away_score) < Number(m.home_score) ? "text-white/45" : ""}>{m.away_score ?? 0}</span>
          {m.home_penalty_score != null && m.away_penalty_score != null && (m.home_penalty_score || m.away_penalty_score) ? <span className="font-sans text-[9px] font-black text-[#BFFE00]">{m.home_penalty_score}-{m.away_penalty_score} pens</span> : null}
        </span>
      ) : <span className="shrink-0 rounded-full bg-white/[.08] px-2.5 py-1 text-[10px] font-black">Predict</span>}
      <ChevronRight className="hidden h-4 w-4 shrink-0 text-white/25 sm:block" />
    </>
  );
  const cls = `flex w-full items-center gap-3 border-b border-white/[.05] py-3 text-left last:border-0 hover:bg-white/[.02] ${star ? "bg-[#BFFE00]/[.03]" : ""}`;
  return live ? <button type="button" onClick={() => onOpen(m)} className={cls}>{row}</button>
    : <Link to={`/matches/${encodeURIComponent(m.id)}${done ? "?view=result" : ""}`} className={cls}>{row}</Link>;
}

function Featured({ m, teams, comp, onOpen }) {
  if (!m) return null;
  const live = isLive(m), done = isDone(m);
  return (
    <section className={`${panel} overflow-hidden`}>
      <div className={`px-4 py-2 text-[10px] font-black uppercase tracking-[.18em] ${live ? "bg-red-500/15 text-red-200" : "bg-[#BFFE00]/10 text-[#BFFE00]"}`}>{live ? "● Featured live" : done ? "Featured result" : "Next big match"}</div>
      <div className="bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,.16),transparent_60%)] p-4 text-center">
        <p className="truncate text-[11px] text-white/50">{comp?.name}{m.round_name ? ` · ${m.round_name}` : ""}</p>
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="min-w-0"><Crest team={teams[m.home_team_id]} name={m.home_team_name} size={52} /><p className="mt-1.5 truncate text-sm font-black">{m.home_team_name}</p></div>
          {live || done ? <p className="font-heading text-5xl leading-none">{m.home_score ?? 0}<span className="mx-1 text-white/25">:</span>{m.away_score ?? 0}</p> : <div><p className="font-heading text-3xl text-white/35">VS</p><p className="text-xs font-black text-[#D9FF74]">{(m.match_time || "").slice(0, 5)}</p></div>}
          <div className="min-w-0"><Crest team={teams[m.away_team_id]} name={m.away_team_name} size={52} /><p className="mt-1.5 truncate text-sm font-black">{m.away_team_name}</p></div>
        </div>
        {live && <Minute match={m} className="mt-2 inline-block rounded-full bg-red-500/20 px-3 py-0.5 text-xs font-black text-red-200" />}
        {m.venue && <p className="mt-2 truncate text-[11px] text-white/40">📍 {m.venue}</p>}
        {live ? <button type="button" onClick={() => onOpen(m)} className="mt-3 min-h-11 w-full rounded-2xl bg-[#BFFE00] text-sm font-black text-black">Follow live</button>
          : <Link to={`/matches/${encodeURIComponent(m.id)}${done ? "?view=result" : ""}`} className="mt-3 flex min-h-11 items-center justify-center rounded-2xl bg-[#BFFE00] text-sm font-black text-black">{done ? "Match report" : "Match preview"}</Link>}
      </div>
    </section>
  );
}

export default function MatchCentre() {
  usePageMeta({ title: "Live Centre | SKOR Africa", description: "Live scores, today's fixtures and results across African competitions on SKOR Africa.", url: "https://skor.africa/match-centre" });
  const { user } = useAuth();
  const [offset, setOffset] = useState(0);
  const [tab, setTab] = useState("all");
  const [sport, setSport] = useState("all");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState(null);
  const day = lagosDay(offset);
  const days = useMemo(() => [-3, -2, -1, 0, 1, 2, 3, 4, 5].map((o) => ({ o, iso: lagosDay(o) })), []);

  const { data: live = [] } = useQuery({ queryKey: ["live-centre-live"], refetchInterval: 20000, staleTime: 10000, queryFn: async () => { const { data } = await skor.supabase.from("matches").select(FIELDS).in("status", LIVE).limit(60); return data || []; } });
  const { data: dayMatches = [], isLoading } = useQuery({ queryKey: ["live-centre-day", day], staleTime: 30000, refetchInterval: offset === 0 ? 30000 : false, queryFn: async () => { const { data } = await skor.supabase.from("matches").select(FIELDS).eq("match_date", day).order("match_time", { ascending: true }).limit(400); return data || []; } });
  const { data: upcomingNext = [] } = useQuery({ queryKey: ["live-centre-next"], staleTime: 120000, queryFn: async () => { const { data } = await skor.supabase.from("matches").select(FIELDS).in("status", ["Scheduled", "scheduled", "Upcoming", "upcoming"]).gte("match_date", lagosDay(0)).order("match_date", { ascending: true }).order("match_time", { ascending: true }).limit(12); return data || []; } });
  const all = useMemo(() => { const map = new Map(); [...(offset === 0 ? live : []), ...dayMatches].forEach((m) => map.set(m.id, m)); return [...map.values()]; }, [live, dayMatches, offset]);
  const tIds = [...new Set([...all, ...upcomingNext].map((m) => m.tournament_id).filter(Boolean))].sort().join(",");
  const teamIds = [...new Set([...all, ...upcomingNext].flatMap((m) => [m.home_team_id, m.away_team_id]).filter(Boolean))].sort().join(",");
  const { data: tournaments = {} } = useQuery({ queryKey: ["live-centre-tournaments", tIds], enabled: !!tIds, staleTime: 600000, queryFn: async () => { const { data } = await skor.supabase.from("tournaments").select("id,name,logo_url,competition_id,sport").in("id", tIds.split(",")); return Object.fromEntries((data || []).map((t) => [t.id, t])); } });
  const { data: teams = {} } = useQuery({ queryKey: ["live-centre-teams", teamIds], enabled: !!teamIds, staleTime: 600000, queryFn: async () => { const { data } = await skor.supabase.from("teams").select("id,name,logo_url,home_color").in("id", teamIds.split(",")); return Object.fromEntries((data || []).map((t) => [t.id, t])); } });
  const { data: follows = [] } = useQuery({ queryKey: ["live-centre-follows", user?.id], enabled: !!user?.id, staleTime: 300000, queryFn: async () => { const { data } = await skor.supabase.from("tournament_followers").select("tournament_id,competition_id").eq("user_id", user.id); return data || []; } });
  const { data: fanHome } = useQuery({ queryKey: ["fan-home"], queryFn: getFanHome, enabled: !!user?.id, retry: false, staleTime: 60000 });
  const { data: weekPlayers = [] } = useQuery({ queryKey: ["live-centre-week-players"], staleTime: 300000, queryFn: async () => {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data } = await skor.supabase.from("player_match_records").select("profile_id,player_name,team_id,goals,assists,rating").gte("created_at", since).neq("verification_status", "disputed").limit(800);
    const map = new Map();
    (data || []).forEach((r) => { const name = String(r.player_name || "").trim(); const key = r.profile_id || (name && name.toLowerCase() !== "unknown" ? name : null); if (!key) return; const c = map.get(key) || { key, profile_id: r.profile_id, name, team_id: r.team_id, g: 0, a: 0 }; c.g += Number(r.goals || 0); c.a += Number(r.assists || 0); map.set(key, c); });
    return [...map.values()].filter((p) => p.g + p.a > 0).sort((a, b) => b.g - a.g || b.a - a.a).slice(0, 6);
  } });

  const myTeamIds = useMemo(() => new Set((fanHome?.teams || []).map((t) => t.team_id)), [fanHome]);
  const followedT = useMemo(() => new Set(follows.map((f) => f.tournament_id).filter(Boolean)), [follows]);
  const followedC = useMemo(() => new Set(follows.map((f) => f.competition_id).filter(Boolean)), [follows]);
  const mine = (m) => myTeamIds.has(m.home_team_id) || myTeamIds.has(m.away_team_id) || followedT.has(m.tournament_id) || followedC.has(m.competition_id || tournaments[m.tournament_id]?.competition_id);

  const sports = useMemo(() => { const c = new Map(); all.forEach((m) => { const s = sportOf(m, tournaments[m.tournament_id]); c.set(s, (c.get(s) || 0) + 1); }); return [...c.entries()].sort((a, b) => b[1] - a[1]); }, [all, tournaments]);
  const bySport = all.filter((m) => sport === "all" || sportOf(m, tournaments[m.tournament_id]) === sport);
  const counts = { all: bySport.length, live: bySport.filter(isLive).length, fixtures: bySport.filter((m) => !isLive(m) && !isDone(m)).length, results: bySport.filter(isDone).length };
  const visible = bySport.filter((m) => {
    if (tab === "live" && !isLive(m)) return false;
    if (tab === "fixtures" && (isLive(m) || isDone(m))) return false;
    if (tab === "results" && !isDone(m)) return false;
    if (filter === "mine" && !mine(m)) return false;
    if (filter !== "all" && filter !== "mine" && m.tournament_id !== filter) return false;
    if (q.trim()) { const s = `${m.home_team_name} ${m.away_team_name} ${tournaments[m.tournament_id]?.name || ""} ${m.venue || ""}`.toLowerCase(); if (!s.includes(q.trim().toLowerCase())) return false; }
    return true;
  });
  const liveNow = bySport.filter(isLive);
  const groups = useMemo(() => {
    const g = new Map();
    visible.forEach((m) => { const k = m.tournament_id || "other"; if (!g.has(k)) g.set(k, []); g.get(k).push(m); });
    const rank = (m) => (isLive(m) ? 0 : isDone(m) ? 2 : 1);
    return [...g.entries()].map(([k, ms]) => [k, ms.sort((a, b) => (mine(b) - mine(a)) || rank(a) - rank(b) || String(a.match_time || "").localeCompare(String(b.match_time || "")))])
      .sort(([, a], [, b]) => (b.some(mine) - a.some(mine)) || (b.some(isLive) - a.some(isLive)) || b.length - a.length);
  }, [visible]);
  const comps = useMemo(() => { const c = new Map(); bySport.forEach((m) => { if (m.tournament_id) c.set(m.tournament_id, (c.get(m.tournament_id) || 0) + 1); }); return [...c.entries()].sort((a, b) => b[1] - a[1]); }, [bySport]);
  const featured = liveNow[0] || bySport.filter((m) => !isDone(m))[0] || upcomingNext[0] || bySport[0] || null;
  const predictMatch = upcomingNext.find((m) => sportOf(m, tournaments[m.tournament_id]) === "football") || null;
  const tableTid = (featured && featured.tournament_id) || comps[0]?.[0] || null;
  const { data: miniTable = [] } = useQuery({ queryKey: ["live-centre-table", tableTid], enabled: !!tableTid, staleTime: 300000, queryFn: async () => { const { data } = await skor.supabase.from("standings").select("team_id,team_name,played,goal_difference,points,group_name,stage_id,rank_position").eq("tournament_id", tableTid).order("points", { ascending: false }).order("goal_difference", { ascending: false }).limit(120); return oneRowPerTeam(data || []).slice(0, 8); } });

  const Sidebar = (
    <div className="space-y-3">
      <section className={`${panel} p-2`}>
        <p className="px-2 pb-1 pt-1 text-[10px] font-black uppercase tracking-[.18em] text-white/45">Sports</p>
        {[["all", all.length], ...sports].map(([s, c]) => <button key={s} type="button" onClick={() => setSport(s)} className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-sm font-bold ${sport === s ? "bg-[#BFFE00] text-black" : "text-white/75 hover:bg-white/[.04]"}`}><span className="w-5 text-center">{s === "all" ? "🏟️" : SPORT_ICON[s] || "🏅"}</span><span className="flex-1 truncate text-left capitalize">{s === "all" ? "All sports" : s}</span><span className={`text-[11px] ${sport === s ? "text-black/60" : "text-white/40"}`}>{c}</span></button>)}
      </section>
      <section className={`${panel} p-2`}>
        <p className="px-2 pb-1 pt-1 text-[10px] font-black uppercase tracking-[.18em] text-white/45">Competitions today</p>
        {user && <button type="button" onClick={() => setFilter(filter === "mine" ? "all" : "mine")} className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-sm font-bold ${filter === "mine" ? "bg-[#BFFE00] text-black" : "text-white/75 hover:bg-white/[.04]"}`}><Star className="h-4 w-4" /><span className="flex-1 text-left">My teams</span></button>}
        {comps.length === 0 && <p className="px-2.5 py-2 text-xs text-white/40">No competitions on this day.</p>}
        {comps.map(([id, c]) => { const t = tournaments[id]; return <button key={id} type="button" onClick={() => setFilter(filter === id ? "all" : id)} className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-sm font-bold ${filter === id ? "bg-[#BFFE00] text-black" : "text-white/75 hover:bg-white/[.04]"}`}><span className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-md bg-white/10 text-[9px] font-black">{t?.logo_url ? <img src={t.logo_url} alt="" className="h-full w-full object-cover" /> : initials(t?.name)}</span><span className="min-w-0 flex-1 truncate text-left">{t?.name || "Competition"}</span><span className={`text-[11px] ${filter === id ? "text-black/60" : "text-white/40"}`}>{c}</span></button>; })}
      </section>
    </div>
  );

  const RightRail = (
    <div className="space-y-3">
      <div className="hidden lg:block"><CommercialSponsorSlot placementKey="match_centre_rail" houseFormat="rectangle" /></div>
      <Featured m={featured} teams={teams} comp={featured ? tournaments[featured.tournament_id] : null} onOpen={setSheet} />
      {predictMatch && (
        <Link to={`/predict`} className="relative block overflow-hidden rounded-3xl border border-[#BFFE00]/25 bg-[linear-gradient(120deg,#101F15,#073B29)] p-4">
          <div className="absolute -right-8 -top-12 h-40 w-40 rounded-full bg-[#BFFE00]/10 blur-2xl" />
          <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]"><Sparkles className="h-3.5 w-3.5" />Predict this fixture</p>
          <p className="mt-1.5 truncate font-black">{predictMatch.home_team_name} vs {predictMatch.away_team_name}</p>
          <p className="text-xs text-white/55">{new Date(`${predictMatch.match_date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}{predictMatch.match_time ? ` · ${predictMatch.match_time.slice(0, 5)}` : ""} · +5 pts, +50 if exact</p>
        </Link>
      )}
      {weekPlayers.length > 0 && (
        <section className={`${panel} p-4`}>
          <div className="flex items-center justify-between"><p className="flex items-center gap-1.5 text-sm font-black"><UserRound className="h-4 w-4 text-[#BFFE00]" />Top players this week</p><Link to="/rankings" className="text-[11px] font-bold text-white/45">Rankings →</Link></div>
          <div className="mt-2 divide-y divide-white/[.05]">{weekPlayers.map((p, i) => {
            const inner = <><b className={`w-5 font-heading text-lg ${i === 0 ? "text-[#BFFE00]" : "text-white/45"}`}>{i + 1}</b><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p.name}</span><span className="block truncate text-[11px] text-white/45">{teams[p.team_id]?.name || ""}</span></span><span className="text-xs font-black">{p.g}⚽ {p.a ? `${p.a}🅰️` : ""}</span></>;
            return p.profile_id ? <Link key={p.key} to={`/players/${encodeURIComponent(p.profile_id)}`} className="flex items-center gap-2 py-2">{inner}</Link> : <div key={p.key} className="flex items-center gap-2 py-2">{inner}</div>;
          })}</div>
        </section>
      )}
      {miniTable.length > 0 && (
        <section className={`${panel} p-4`}>
          <div className="flex items-center justify-between"><p className="flex min-w-0 items-center gap-1.5 text-sm font-black"><Trophy className="h-4 w-4 shrink-0 text-[#BFFE00]" /><span className="truncate">{tournaments[tableTid]?.name || "Table"}</span></p>{tournaments[tableTid]?.competition_id && <Link to={`/competitions/${tournaments[tableTid].competition_id}`} className="shrink-0 text-[11px] font-bold text-white/45">Full table →</Link>}</div>
          <table className="mt-2 w-full text-xs"><thead><tr className="text-[10px] text-white/40"><th className="py-1 text-left">#</th><th className="py-1 text-left">Team</th><th className="py-1">P</th><th className="py-1">GD</th><th className="py-1">Pts</th></tr></thead>
            <tbody>{miniTable.map((r, i) => <tr key={`${r.team_id}-${i}`} className="border-t border-white/[.05]"><td className="py-1.5 text-white/45">{i + 1}</td><td className="max-w-[130px] truncate py-1.5 font-bold">{r.team_name}</td><td className="py-1.5 text-center">{r.played ?? 0}</td><td className="py-1.5 text-center">{r.goal_difference ?? 0}</td><td className="py-1.5 text-center font-black text-[#BFFE00]">{r.points ?? 0}</td></tr>)}</tbody></table>
        </section>
      )}
      <Link to="/discover" className="flex items-center justify-between rounded-3xl border border-[#BFFE00]/20 bg-[#BFFE00]/[.04] p-4"><span><span className="block text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Competition directory</span><span className="mt-1 block text-sm font-black">Find a league, cup or tournament</span></span><Trophy className="h-5 w-5 text-[#BFFE00]" /></Link>
      <Link to="/fan-league" className="flex items-center justify-between rounded-3xl border border-orange-400/25 bg-orange-400/[.05] p-4"><span><span className="block text-[10px] font-black uppercase tracking-[.18em] text-orange-300">Fan League</span><span className="mt-1 block text-sm font-black">Predict, react, check in daily and climb the table</span></span><span className="text-2xl">🔥</span></Link>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#070B08] pb-28 text-white">
      <section className="border-b border-white/10 bg-[radial-gradient(circle_at_15%_0%,rgba(191,254,0,.14),transparent_35%),linear-gradient(135deg,#0d1811,#070b08_65%)]">
        <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 lg:py-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="inline-flex items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-[.2em] text-red-300"><Radio className="h-3.5 w-3.5" />Live sport</p><h1 className="mt-2 font-heading text-4xl leading-none sm:text-6xl">LIVE CENTRE</h1><p className="mt-1 text-sm text-white/55">Live scores, fixtures and results across African competitions.</p></div>
            <div className="grid w-full grid-cols-4 gap-2 sm:w-auto">
              {[["Live", liveNow.length, true], ["Fixtures", counts.fixtures], ["Results", counts.results], ["Competitions", comps.length]].map(([l, v, hot]) => <div key={l} className="rounded-2xl border border-white/10 bg-white/[.04] px-3 py-2.5 sm:px-5"><p className="flex items-center gap-1.5 font-heading text-2xl leading-none sm:text-3xl">{hot && v > 0 && <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />}{v}</p><p className="mt-1 text-[10px] font-bold text-white/50">{l}</p></div>)}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">
        <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)_330px]">
          <aside className="hidden lg:block"><div className="sticky top-20">{Sidebar}</div></aside>

          <main className="min-w-0 space-y-4">
            <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
              {days.map(({ o, iso }) => { const d = new Date(`${iso}T12:00:00`); return <button key={iso} type="button" onClick={() => setOffset(o)} className={`min-w-[60px] flex-1 shrink-0 rounded-2xl border py-2 text-center ${o === offset ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/10 bg-[#0D1310] hover:border-white/25"}`}><span className={`block text-[9px] font-black ${o === offset ? "text-black/70" : "text-white/50"}`}>{o === 0 ? "TODAY" : d.toLocaleDateString("en-GB", { weekday: "short" }).toUpperCase()}</span><b className="font-heading text-2xl leading-none">{d.getDate()}</b></button>; })}
              <label className="relative grid min-w-[46px] shrink-0 cursor-pointer place-items-center rounded-2xl border border-white/10 bg-[#0D1310]" title="Pick a date"><CalendarDays className="h-5 w-5 text-white/60" /><input type="date" aria-label="Pick a date" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => { if (!e.target.value) return; const diff = Math.round((new Date(`${e.target.value}T12:00:00`) - new Date(`${lagosDay(0)}T12:00:00`)) / 86400000); setOffset(diff); }} /></label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1">
                {[["all", "All"], ["live", "Live"], ["fixtures", "Fixtures"], ["results", "Results"]].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-9 rounded-xl px-3 text-xs font-black ${tab === k ? (k === "live" ? "bg-red-500 text-white" : "bg-[#BFFE00] text-black") : "text-white/60"}`}>{l} <span className="opacity-60">{counts[k]}</span></button>)}
              </div>
              <label className="flex min-h-11 min-w-[200px] flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-[#0D1310] px-3"><Search className="h-4 w-4 text-white/35" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search team, competition or venue" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
            </div>

            {/* Mobile: sports + competitions as chips */}
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
              {sports.length > 1 && [["all", "All sports"], ...sports.map(([s]) => [s, `${SPORT_ICON[s] || "🏅"} ${s}`])].map(([k, l]) => <button key={`s-${k}`} type="button" onClick={() => setSport(k)} className={`min-h-9 shrink-0 rounded-xl px-3 text-xs font-black capitalize ${sport === k ? "bg-white text-black" : "bg-white/[.07] text-white/75"}`}>{l}</button>)}
              {user && <button type="button" onClick={() => setFilter(filter === "mine" ? "all" : "mine")} className={`min-h-9 shrink-0 rounded-xl px-3 text-xs font-black ${filter === "mine" ? "bg-[#BFFE00] text-black" : "bg-white/[.07] text-white/75"}`}>⭐ My teams</button>}
              {comps.slice(0, 10).map(([id]) => <button key={id} type="button" onClick={() => setFilter(filter === id ? "all" : id)} className={`min-h-9 max-w-[170px] shrink-0 truncate rounded-xl px-3 text-xs font-black ${filter === id ? "bg-[#BFFE00] text-black" : "bg-white/[.07] text-white/75"}`}>{tournaments[id]?.name || "Competition"}</button>)}
            </div>

            {liveNow.length > 0 && tab !== "fixtures" && tab !== "results" && (
              <section>
                <div className="mb-2 flex items-center justify-between"><p className="text-[10px] font-black uppercase tracking-[.18em] text-red-300">● Live now · {liveNow.length}</p><span className="text-[11px] text-white/40">Updates every 20 seconds</span></div>
                <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0 2xl:grid-cols-3">{liveNow.map((m) => <LiveCard key={m.id} m={m} teams={teams} comp={tournaments[m.tournament_id]} onOpen={setSheet} />)}</div>
              </section>
            )}

            <CommercialSponsorSlot placementKey="match_centre_list_inline" />

            <div className="lg:hidden"><Featured m={!liveNow.length ? featured : null} teams={teams} comp={featured ? tournaments[featured.tournament_id] : null} onOpen={setSheet} /></div>

            {isLoading ? <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-[#BFFE00]" /> : groups.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-white/10 p-10 text-center text-sm text-white/50">{filter === "mine" ? "No matches for your teams on this day. Follow a competition or pick your team in My SKOR." : tab === "live" ? "No live matches right now." : "No matches on this day."}{upcomingNext.length > 0 && offset === 0 && <button type="button" onClick={() => { const d = upcomingNext[0].match_date; const diff = Math.round((new Date(`${d}T12:00:00`) - new Date(`${lagosDay(0)}T12:00:00`)) / 86400000); setOffset(diff); setTab("all"); }} className="mt-3 block w-full text-sm font-black text-[#BFFE00]">Go to the next match day →</button>}</div>
            ) : (
              <div className="grid gap-4 2xl:grid-cols-2">
                {groups.map(([tid, ms]) => {
                  const comp = tournaments[tid];
                  return (
                    <section key={tid} className={`${panel} overflow-hidden`}>
                      <div className="flex items-center gap-2 border-b border-white/[.06] bg-white/[.02] px-4 py-2.5">
                        <span className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-lg bg-[#BFFE00] text-[9px] font-black text-black">{comp?.logo_url ? <img src={comp.logo_url} alt="" className="h-full w-full object-cover" /> : initials(comp?.name)}</span>
                        <b className="min-w-0 flex-1 truncate text-sm">{comp?.name || "Other matches"}</b>
                        <span className="shrink-0 text-[11px] text-white/40">{ms.length} match{ms.length === 1 ? "" : "es"}</span>
                        {comp?.competition_id && <Link to={`/competitions/${comp.competition_id}`} className="shrink-0 text-[11px] font-bold text-[#BFFE00]">Table →</Link>}
                      </div>
                      <div className="px-4">{ms.map((m) => <MatchRow key={m.id} m={m} teams={teams} myTeamIds={myTeamIds} onOpen={setSheet} />)}</div>
                    </section>
                  );
                })}
              </div>
            )}

            <div className="space-y-3 lg:hidden">{RightRail}</div>
          </main>

          <aside className="hidden lg:block">{RightRail}</aside>
        </div>
      </div>
      {sheet && <QuickSheet match={sheet} teams={teams} comp={tournaments[sheet.tournament_id]} onClose={() => setSheet(null)} />}
    </div>
  );
}
