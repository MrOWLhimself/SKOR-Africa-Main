import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { resultLabel, unitLabel } from '@/lib/sportPublicDetails';
import { supabase } from '@/lib/supabase';
import SportScoreEntry from '@/components/matchday/SportScoreEntry';
import { sportRules } from '@/lib/sportRules';
import { supportsPoints } from '@/lib/pointScoring';
import PointByPointConsole from '@/components/matchday/PointByPointConsole';

// A sport without a configured engine must never inherit football controls.
export default function SharedSportMatchPanel({ match, canEdit = false }) {
  const query = useQuery({
    queryKey: ['shared-sport-match', match.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('sport_engine_events').select('id,binding_id,scoring_mode,status,home_score,away_score,round_number,score_detail,verification_status').eq('match_id', match.id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: units, error: unitError } = await supabase.from('sport_engine_event_units').select('unit_number,unit_type,home_score,away_score').eq('event_id', data.id).order('unit_number');
      if (unitError) throw unitError;
      return { ...data, units: units || [] };
    },
    staleTime: 15000,
    refetchInterval: match.status === 'Live' ? 15000 : false,
  });
  const quick = canEdit && !match.waug_event_id && sportRules(match.sport);
  const pointsOk = quick && supportsPoints(match.sport);
  const [mode, setMode] = useState('points');
  return <>
  {pointsOk && <div className="mb-3 inline-flex rounded-xl border border-border p-1 text-sm font-bold" role="tablist">
    {[['points', 'Point by point'], ['quick', 'Quick result']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`min-h-10 rounded-lg px-4 ${mode === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{l}</button>)}
  </div>}
  {pointsOk && mode === 'points' && <div className="mb-4"><PointByPointConsole match={match} sport={match.sport} /></div>}
  {quick && (!pointsOk || mode === 'quick') && <SportScoreEntry match={match} sport={match.sport} className="mb-4" />}
  <section className="rounded-2xl border border-white/10 bg-[#0D1310] p-5 text-white">
    <h2 className="text-xl font-bold">{match.sport} match record</h2>
    {query.isLoading ? <p className="mt-3 text-sm" role="status">Loading match details...</p> : query.isError ? <p className="mt-3 text-sm" role="alert">Match details could not load. <button className="min-h-11 underline" onClick={() => query.refetch()}>Try again</button></p> : <>
      {query.data?.scoring_mode==='wins_spread'&&<div className="mt-4 space-y-2 text-sm"><p>Round {query.data.round_number||'to be confirmed'}</p>{query.data.home_score!=null&&query.data.away_score!=null&&<><p className="text-xl font-bold">{query.data.home_score} – {query.data.away_score}</p><p>Spread: {query.data.home_score-query.data.away_score}</p><p className="text-white/60">{resultLabel(match,{result_status:query.data.verification_status})||'Result awaiting verification'}</p></>}</div>}
      {query.data?.units.map(unit => <p key={`${unit.unit_type}-${unit.unit_number}`} className="mt-3 text-sm">{unitLabel(match.sport,{type:unit.unit_type,number:unit.unit_number})}: {unit.home_score} - {unit.away_score}</p>)}
      {!query.data && <p className="mt-3 text-sm text-white/70">Supporting sport results have not been published yet.</p>}
      {canEdit && !query.data && !sportRules(match.sport) && <p className="mt-3 text-sm text-white/70">Scoring will be available after the competition's sport rules and match setup are confirmed.</p>}
      {canEdit && query.data && <a className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-[#BFFE00]/30 px-4 text-sm text-[#BFFE00]" href={`/sport-engine/manage?id=${encodeURIComponent(match.tournament_id)}`}>Manage sport results</a>}
    </>}
  </section>
  </>;
}
