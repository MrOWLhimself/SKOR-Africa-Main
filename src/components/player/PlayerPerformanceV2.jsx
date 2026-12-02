import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowRight, BarChart3, CheckCircle2, Clock, Crosshair, Star } from "lucide-react";
import { skor } from "@/api/skorClient";
import { getPlayerMatchRecords, calculatePlayerMatchStats } from '@/lib/playerMatchStats';

const n = (value) => Number(value) || 0;
const sum = (rows, key) => rows.reduce((total, row) => total + n(row[key]), 0);

export default function PlayerPerformanceV2({ profile }) {
  const [view, setView] = useState("overview");

  const { data: records = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["canonical-player-match-records", profile?.id],
    queryFn: async () => {
      return getPlayerMatchRecords(profile?.id);
    },
    enabled: !!profile?.id,
  });
  const confirmedRecords = records.filter(row => row.appearance_confirmed);
  const matchIds = [...new Set(confirmedRecords.map((row) => row.match_id).filter(Boolean))];
  const { data: matches = [] } = useQuery({
    queryKey: ["player-performance-matches-v2", matchIds.join(",")],
    queryFn: async () => {
      if (!matchIds.length) return [];
      const { data } = await skor.supabase.from("matches").select("id,match_date,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,tournament_id,competition_id,round_name").in("id", matchIds);
      return data || [];
    },
    enabled: matchIds.length > 0,
  });
  const matchMap = useMemo(() => Object.fromEntries(matches.map((row) => [row.id, row])), [matches]);
  const totals = useMemo(() => {
    const attempted = sum(records, "passes_attempted");
    const completed = sum(records, "passes_completed");
    const ratings = confirmedRecords.filter(row=>row.rating != null && row.rating !== "").map((row) => Number(row.rating)).filter(Number.isFinite);
    const shared = calculatePlayerMatchStats(records);
    return {
      appearances: shared.appearances,
      starts: sum(records, "starts"), minutes: shared.minutes, goals: shared.goals, assists: shared.assists,
      shots: sum(records, "shots"), shotsOnTarget: sum(records, "shots_on_target"), completed, attempted,
      passAccuracy: attempted ? Math.round((completed / attempted) * 100) : null,
      keyPasses: sum(records, "key_passes"), tackles: sum(records, "tackles_won"), interceptions: sum(records, "interceptions"),
      clearances: sum(records, "clearances"), saves: sum(records, "goalkeeper_saves"), yellow: shared.yellowCards, red: shared.redCards,
      rating: ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2) : null,
    };
  }, [records]);
  const competitions = useMemo(() => {
    const map = new Map();
    records.forEach((row) => {
      const key = row.tournament_id || row.competition_id;
      if (!key) return;
      const current = map.get(key) || { id: key, matches: new Set(), goals: 0, assists: 0, minutes: 0 };
      if (row.appearance_confirmed) current.matches.add(row.match_id); current.goals += n(row.goals); current.assists += n(row.assists); if (row.appearance_confirmed) current.minutes += n(row.minutes_played);
      map.set(key, current);
    });
    return [...map.values()].map((row) => ({ ...row, appearances: row.matches.size }));
  }, [records]);
  if (isLoading) return <div className="h-40 animate-pulse rounded-3xl bg-white/5"/>;
  if (isError) return <section role="alert" className="rounded-3xl border border-white/10 p-6"><p>Performance information could not be loaded.</p><button onClick={()=>refetch()} className="mt-3 min-h-11 text-primary">Try again</button></section>;
  if (!records.length) return <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-7"><p className="text-xs uppercase tracking-[0.2em] text-primary">Verified performance</p><h2 className="font-heading text-3xl mt-2">Match data is still being built</h2><p className="mt-2 text-sm text-white/45">Statistics will appear after a lineup, substitution, match event or organizer confirmation proves participation.</p></section>;
  const cards = [["Appearances",totals.appearances,Activity],["Minutes",totals.minutes,Clock],["Goals",totals.goals,Crosshair],["Average rating",totals.rating || "-",Star]];
  return <section className="rounded-3xl border border-white/10 bg-[#101318] overflow-hidden">
    <div className="p-6 border-b border-white/10"><p className="text-xs uppercase tracking-[0.2em] text-primary">Verified performance</p><div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-heading text-3xl">Player intelligence</h2><p className="text-sm text-white/45">Only competitions and matches where this player appeared are included.</p></div><div className="flex rounded-xl bg-black/30 p-1">{["overview","matches","competitions"].map((item)=><button key={item} onClick={()=>setView(item)} className={`rounded-lg px-3 py-2 text-xs capitalize ${view===item?"bg-primary text-black":"text-white/45"}`}>{item}</button>)}</div></div></div>
    {view==="overview" && <div className="p-6 space-y-5"><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{cards.map(([label,value,Icon])=><div key={label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><Icon className="h-4 w-4 text-primary"/><p className="font-heading text-3xl mt-3">{value}</p><p className="text-[10px] uppercase tracking-wider text-white/35">{label}</p></div>)}</div><div className="grid gap-3 md:grid-cols-3"><StatGroup title="Attacking" rows={[["Shots",totals.shots],["On target",totals.shotsOnTarget],["Assists",totals.assists],["Key passes",totals.keyPasses]]}/><StatGroup title="Passing" rows={[["Completed",totals.completed],["Attempted",totals.attempted],["Accuracy",totals.passAccuracy==null?"-":`${totals.passAccuracy}%`],["Per match",totals.appearances?Math.round(totals.completed/totals.appearances):0]]}/><StatGroup title="Defending" rows={[["Tackles won",totals.tackles],["Interceptions",totals.interceptions],["Clearances",totals.clearances],["Saves",totals.saves]]}/></div><p className="text-[11px] text-white/30">A rating is shown only when the match has enough verified participation and event data. Partial records are labelled with their confidence level.</p></div>}
    {view==="matches" && <div className="divide-y divide-white/10">{[...confirmedRecords].sort((a,b)=>String(matchMap[b.match_id]?.match_date||"").localeCompare(String(matchMap[a.match_id]?.match_date||""))).map((row)=>{const match=matchMap[row.match_id]||{};const opponent=row.team_id===match.home_team_id?match.away_team_name:match.home_team_name;return <a href={`/matches/${row.match_id}`} key={row.record_key} className="flex items-center gap-4 p-4 hover:bg-white/[0.03]"><div className="min-w-0 flex-1"><p className="font-medium truncate">vs {opponent||"Opponent"}</p><p className="text-xs text-white/35">{match.match_date||"Date pending"} · {row.is_starter?"Started":"Substitute"} · {row.minutes_played||0} min</p></div><div className="text-right"><p className="font-heading text-xl text-primary">{row.rating||"-"}</p><p className="text-[9px] uppercase text-white/30">{String(row.rating_confidence||"limited").replaceAll("_"," ")}</p></div><ArrowRight className="h-4 w-4 text-white/20"/></a>})}</div>}
    {view==="competitions" && <div className="grid gap-3 p-6 md:grid-cols-2">{competitions.map((row)=><div key={row.id} className="rounded-2xl border border-white/10 p-4"><div className="flex items-center justify-between"><p className="font-medium">Competition record</p><CheckCircle2 className="h-4 w-4 text-primary"/></div><p className="text-xs text-white/35 mt-1 break-all">{row.id}</p><div className="mt-4 grid grid-cols-4 text-center"><Mini label="Apps" value={row.appearances}/><Mini label="Goals" value={row.goals}/><Mini label="Assists" value={row.assists}/><Mini label="Minutes" value={row.minutes}/></div></div>)}</div>}
  </section>;
}

function StatGroup({ title, rows }) { return <div className="rounded-2xl border border-white/10 p-4"><div className="flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary"/><h3 className="font-medium">{title}</h3></div><div className="mt-3 divide-y divide-white/10">{rows.map(([label,value])=><div key={label} className="flex justify-between py-2 text-sm"><span className="text-white/40">{label}</span><span>{value}</span></div>)}</div></div> }
function Mini({ label, value }) { return <div><p className="font-heading text-2xl">{value}</p><p className="text-[9px] uppercase text-white/30">{label}</p></div> }
