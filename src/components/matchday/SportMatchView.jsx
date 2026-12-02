import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { sportPublicPresentation } from '@/lib/sportPublicPresentation';
import SportMatchCentreCard from '@/components/matchcentre/SportMatchCentreCard';
import SportScoreUnits from '@/components/sports/SportScoreUnits';
import SharedSportMatchPanel from './SharedSportMatchPanel';
import PointByPointLive from './PointByPointLive';
import useCanScoreMatch from '@/hooks/useCanScoreMatch';
import PublicSetSportBox from '@/components/setsport/PublicSetSportBox';
import PublicTieBox from '@/components/ties/PublicTieBox';
import { supportsPoints } from '@/lib/pointScoring';
import { BarChart3 } from 'lucide-react';

export default function SportMatchView({match}) {
 const p=sportPublicPresentation(match.sport);
 const canScore=useCanScoreMatch(match);
 const pro=supportsPoints(match.sport)&&!match.waug_event_id;

 const details=useQuery({queryKey:['sport-match-public-details',match.id],enabled:['volleyball','tennis','table tennis','badminton','squash'].includes(p.sport),queryFn:async()=>{const {data,error}=await supabase.rpc('sport_public_details_v1',{p_competition_id:match.competition_id||null,p_tournament_id:match.tournament_id||null});if(error)throw error;const rows=Array.isArray(data)?data:data?.matches||data?.details||[];return rows.find(r=>String(r.match_id)===String(match.id))||{};}});
 return <main className="mx-auto max-w-5xl space-y-5 px-4 py-8"><Link className="inline-flex min-h-11 items-center text-primary" to={match.waug_event_id?'/waug2026':'/match-centre'}>← Back to {match.waug_event_id?'WAUG 2026':'Match Centre'}</Link><h1 className="text-3xl font-bold">{match.sport} {p.unit.toLowerCase()} centre</h1><p className="text-muted-foreground">{p.focus}</p><SportMatchCentreCard match={match}/>{canScore&&pro&&<Link to={`/match-desk/sport/${encodeURIComponent(match.id)}`} className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4"><span><span className="block text-[10px] font-black uppercase tracking-[.2em] text-primary">Match Desk · advanced</span><span className="block text-xl font-bold">Open the stat console</span><span className="block text-xs text-muted-foreground">Lineups, every rally with the player, serve, timeouts and substitutions, full box score and the SKOR match report.</span></span><BarChart3 className="h-8 w-8 shrink-0 text-primary"/></Link>}{canScore&&pro&&['tennis','table tennis','badminton','squash'].includes(String(match.sport||'').trim().toLowerCase())&&<Link to={`/match-desk/tie/${encodeURIComponent(match.id)}`} className="flex items-center justify-between gap-3 rounded-2xl border border-border p-4"><span><span className="block text-[10px] font-black uppercase tracking-[.2em] text-primary">Team fixture</span><span className="block text-lg font-bold">Team tie console (singles and doubles rubbers)</span><span className="block text-xs text-muted-foreground">For a fixture between two teams made of several matches. The tie score and the table follow the rubbers won.</span></span><span className="text-sm font-bold text-primary">Open →</span></Link>}<PointByPointLive match={match}/><PublicTieBox matchId={match.id}/><PublicSetSportBox matchId={match.id}/>
 {['racket'].includes(p.family)||p.sport==='volleyball'?<section className="rounded-2xl border p-5"><h2 className="mb-4 text-xl font-bold">{p.sport==='squash'?'Game scores':'Set scores'}</h2>{details.isLoading?<p role="status">Loading scores...</p>:details.isError?<p role="alert">Score details could not load. <button className="underline min-h-11" onClick={()=>details.refetch()}>Retry</button></p>:<SportScoreUnits match={match} detail={details.data||{}} sport={match.sport} dark={false}/>}</section>:null}

 <SharedSportMatchPanel match={match} canEdit={canScore}/>
 {match.post_match_report&&<section className="rounded-2xl border p-5"><h2 className="text-xl font-bold">Report</h2><p className="mt-3 whitespace-pre-wrap">{typeof match.post_match_report==='string'?match.post_match_report:JSON.stringify(match.post_match_report,null,2)}</p></section>}
 </main>;
}
