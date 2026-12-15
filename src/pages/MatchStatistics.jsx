import CoverageBadge, { RATINGS_EXPLAINER } from '@/components/ratings/CoverageBadge';
import React, { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Activity, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getMatchStatistics, subscribeMatchStatistics } from '@/lib/matchStatsService';
import { MatchAnalysisPanel } from '@/components/analysis/AnalysisStats';
import { getMatchRatings, getMotmRecommendation, subscribeRatings } from '@/lib/ratingService';
import SpatialMatchAnalysis from '@/components/spatial/SpatialMatchAnalysis';

const pct = v => v == null ? '—' : `${Number(v).toFixed(Number(v) % 1 ? 1 : 0)}%`;
const val = (v, available = true) => !available || v == null ? '—' : v;

function TeamComparison({ data, coverage, match }) {
  if (data.length < 2) return null;
  const a = data.find(t => t.team_id === match?.home_team_id) || data[0];
  const b = data.find(t => t.team_id === match?.away_team_id) || data.find(t => t.team_id !== a?.team_id) || data[1];
  const aName = a?.team_id === match?.home_team_id ? match?.home_team_name : (a?.team_id === match?.away_team_id ? match?.away_team_name : a?.team_id);
  const bName = b?.team_id === match?.away_team_id ? match?.away_team_name : (b?.team_id === match?.home_team_id ? match?.home_team_name : b?.team_id);
  const available = new Set([...(a?.coverage?.available || []), ...(b?.coverage?.available || [])]);
  const has = (key, fallback) => available.has(key) || fallback || a?.[key] != null || b?.[key] != null;
  const rows = [
    ['Goals', 'goals', has('goals', true)], ['Shots', 'shots', has('shots', coverage.attack)],
    ['Shots on target', 'shots_on_target', has('shots_on_target', coverage.attack)],
    ['Corners', 'corners', has('corners')], ['Fouls', 'fouls', has('fouls')],
    ['Offsides', 'offsides', has('offsides')], ['Yellow cards', 'yellow_cards', has('yellow_cards')],
    ['Red cards', 'red_cards', has('red_cards')], ['Saves', 'saves', has('saves')],
    ['Passes', 'passes_attempted', has('passes_attempted', coverage.passing)],
    ['Pass accuracy', 'pass_accuracy', has('pass_accuracy', coverage.passing), true],
    ['Key passes', 'key_passes', has('key_passes', coverage.passing)],
    ['Ground duels won', 'ground_duels_won', has('ground_duels_won', coverage.duels)],
    ['Aerial duels won', 'aerial_duels_won', has('aerial_duels_won', coverage.duels)],
    ['Tackles won', 'tackles_won', has('tackles_won', coverage.defence)],
    ['Interceptions', 'interceptions', has('interceptions', coverage.defence)],
    ['Recoveries', 'recoveries', has('recoveries', coverage.defence)],
    ['Crosses', 'crosses_attempted', has('crosses_attempted', coverage.attack)],
    ['Errors', 'errors', has('errors', coverage.errors)],
  ].filter(([, , isAvailable]) => isAvailable);
  return <div className="rounded-3xl border bg-card overflow-hidden">
    <div className="grid grid-cols-[1fr_auto_1fr] gap-3 p-4 border-b text-center font-heading text-lg"><span>{aName}</span><span className="text-muted-foreground text-xs self-center">TEAM STATS</span><span>{bName}</span></div>
    <div className="divide-y">{rows.map(([label,key,available,isPct]) => <div key={key} className="grid grid-cols-[1fr_1.4fr_1fr] items-center px-4 py-3 text-sm text-center"><strong>{isPct ? pct(available ? a[key] : null) : val(a[key],available)}</strong><span className="text-muted-foreground">{label}</span><strong>{isPct ? pct(available ? b[key] : null) : val(b[key],available)}</strong></div>)}</div>
  </div>;
}

function PlayerPanel({ players, coverage }) {
  const [selectedId, setSelectedId] = useState(null);
  const played = players.filter(p => p.appearance);
  const selected = played.find(p => p.id === selectedId) || played[0];
  useEffect(() => { if (!selectedId && played[0]) setSelectedId(played[0].id); }, [selectedId, played]);
  if (!selected) return null;
  const groups = [
    ['Summary', [['Minutes','minutes_played',true],['Goals','goals',true],['Assists','assists',true],['Yellow cards','yellow_cards',true],['Red cards','red_cards',true]]],
    ['Attack', [['Shots','shots',coverage.attack],['On target','shots_on_target',coverage.attack],['Off target','shots_off_target',coverage.attack],['Blocked','shots_blocked',coverage.attack],['Woodwork','shots_woodwork',coverage.attack],['Dribbles','dribbles_attempted',coverage.attack]]],
    ['Passing', [['Passes','passes_attempted',coverage.passing],['Completed','passes_completed',coverage.passing],['Accuracy','pass_accuracy',coverage.passing,true],['Key passes','key_passes',coverage.passing],['Progressive','progressive_passes',coverage.passing],['Final third','final_third_passes',coverage.passing]]],
    ['Duels & defence', [['Ground duels','ground_duels',coverage.duels],['Ground won','ground_duels_won',coverage.duels],['Aerial duels','aerial_duels',coverage.duels],['Aerial won','aerial_duels_won',coverage.duels],['Tackles won','tackles_won',coverage.defence],['Interceptions','interceptions',coverage.defence],['Recoveries','recoveries',coverage.defence]]],
  ];
  return <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
    <div className="rounded-3xl border bg-card p-3 max-h-[580px] overflow-auto">{played.map(p => <button key={p.id} onClick={() => setSelectedId(p.id)} className={`w-full rounded-2xl p-3 mb-2 text-left ${p.id===selected.id?'bg-primary text-primary-foreground':'bg-muted/40'}`}><div className="font-heading">{p.player_name}</div><div className="text-xs opacity-70">{p.is_starter?'Starter':'Substitute'} · {p.minutes_played || 0} min</div></button>)}</div>
    <div className="rounded-3xl border bg-card p-5"><div className="mb-5"><h2 className="font-heading text-2xl">{selected.player_name}</h2><p className="text-sm text-muted-foreground">{selected.minutes_played || 0} minutes · {selected.is_starter?'Started':'Substitute appearance'}</p></div><div className="space-y-5">{groups.map(([title,stats]) => <section key={title}><h3 className="text-xs uppercase tracking-widest text-muted-foreground mb-2">{title}</h3><div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{stats.map(([label,key,available,isPct]) => <div key={key} className="rounded-2xl bg-muted/40 p-3"><div className="text-xl font-heading">{isPct?pct(available?selected[key]:null):val(selected[key],available)}</div><div className="text-xs text-muted-foreground">{label}</div></div>)}</div></section>)}</div></div>
  </div>;
}

export default function MatchStatistics() {
  const { matchId } = useParams();
  const [data,setData] = useState(null); const [ratings,setRatings]=useState([]); const [motm,setMotm]=useState(null); const [loading,setLoading] = useState(true); const [error,setError] = useState('');
  const load = async () => { try { setError(''); const [stats, rs, mr]=await Promise.all([getMatchStatistics(matchId),getMatchRatings(matchId).catch(()=>[]),getMotmRecommendation(matchId).catch(()=>null)]); setData(stats);setRatings(rs||[]);setMotm(mr); } catch(e){ setError(e.message||'Unable to load match statistics'); } finally { setLoading(false); } };
  useEffect(() => { load(); const stop=subscribeMatchStatistics(matchId,load); const stopRatings=subscribeRatings(matchId,load); return ()=>{stop();stopRatings();}; }, [matchId]);
  const coverage = data?.coverage?.coverage || { official:true };
  const teams = useMemo(() => data?.teams || [], [data]);
  if (loading) return <div className="min-h-screen grid place-items-center"><RefreshCw className="animate-spin"/></div>;
  if (error) return <div className="p-6 max-w-xl mx-auto"><p className="text-destructive">{error}</p></div>;
  const m=data.match;
  return <main className="min-h-screen bg-background"><div className="mx-auto max-w-6xl px-4 py-6 space-y-5">
    <div className="flex items-center justify-between gap-3"><Button variant="ghost" asChild><Link to={`/matches/${m.id}`}><ArrowLeft className="mr-2 h-4 w-4"/>Match</Link></Button><div className="flex gap-2"><Badge variant="outline">{data.coverage?.coverage_level || 'BASIC'} DATA</Badge><Badge>OFFICIAL MATCH DATA</Badge></div></div>
    <section className="rounded-[2rem] border bg-card p-5 sm:p-7"><div className="flex items-center gap-2 text-primary text-xs uppercase tracking-widest"><Activity className="h-4 w-4"/>Match statistics</div><div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-center"><div><h1 className="font-heading text-2xl sm:text-3xl">{m.home_team_name}</h1></div><div className="font-heading text-4xl sm:text-5xl">{m.home_score ?? 0}<span className="px-2 text-muted-foreground">:</span>{m.away_score ?? 0}</div><div><h1 className="font-heading text-2xl sm:text-3xl">{m.away_team_name}</h1></div></div><div className="mt-4 text-center text-sm text-muted-foreground">{m.round_name || (m.round_number ? `Round ${m.round_number}` : 'Match')} · {m.venue || 'Venue TBC'}</div></section>
    {data.coverage?.coverage_level==='BASIC' && <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm"><ShieldCheck className="inline h-4 w-4 mr-2"/>Official facts and participation are available. Advanced categories are hidden because granular analysis coverage is unavailable.</div>}
    <MatchAnalysisPanel match={m}/>
    {ratings.length>0 && <section className="rounded-3xl border bg-card p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="font-heading text-2xl">SKOR Player Ratings</h2><p className="text-sm text-muted-foreground">Provisional ratings based on the current statistics calculation. <Link to={RATINGS_EXPLAINER} className="underline">How ratings work</Link></p></div>{motm?.recommended_player_id&&<Badge>Recommended MOTM {ratings.find(r=>r.player_id===motm.recommended_player_id)?.player_name||motm.recommended_player_id}</Badge>}</div><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{ratings.filter(r=>r.eligible).slice(0,12).map(r=><div key={r.player_id} className="rounded-2xl bg-muted/40 p-3 flex items-center justify-between gap-3"><div><div className="font-medium">{r.player_name}</div><div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">{r.position_group}<CoverageBadge coverage={r.coverage||r.mode} estimated={r.minutes_estimated} confidence={r.confidence} completeness={r.completeness} compact/></div></div><Link to={RATINGS_EXPLAINER} className="font-heading text-3xl text-primary" title="How SKOR ratings work">{Number(r.rating).toFixed(1)}</Link></div>)}</div></section>}
    <TeamComparison data={teams} coverage={coverage} match={m}/>{data.coverage?.coverage_level!=='BASIC'&&<SpatialMatchAnalysis match={m}/>}<PlayerPanel players={data.players} coverage={coverage}/>
  </div></main>;
}
