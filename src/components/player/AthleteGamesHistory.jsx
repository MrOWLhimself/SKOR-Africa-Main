import WaugHonours from '@/components/waug/WaugHonours';
import WaugAthleteStatistics from '@/components/waug/WaugAthleteStatistics';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';

async function loadGamesHistory(personId) {
  const { data: athletes, error } = await supabase.from('game_athletes')
    .select('id,game_id,registration_status,accreditation_status')
    .eq('sport_person_id', personId);
  if (error) throw error;
  if (!athletes?.length) return [];

  const gameIds = [...new Set(athletes.map(a => a.game_id))];
  const athleteIds = athletes.map(a => a.id);
  const [gamesResult, entriesResult, medalsResult, awardsResult, athleticsResult] = await Promise.all([
    supabase.from('multi_sport_games').select('id,name,slug,edition,is_public,status').in('id', gameIds).eq('is_public', true),
    supabase.from('game_athlete_sport_entries').select('athlete_id,sport_id,game_sports(name)').in('athlete_id', athleteIds),
    supabase.from('game_medals').select('id,athlete_id,medal,category').in('athlete_id', athleteIds).eq('verification_status', 'verified'),
    supabase.from('game_individual_awards').select('id,athlete_id,award_label,sport_name').in('athlete_id', athleteIds).eq('is_verified', true).eq('status', 'active'),
    supabase.from('game_athletics_entries').select('id,athlete_id,game_athletics_disciplines(name)').in('athlete_id', athleteIds),
  ]);
  for (const result of [gamesResult, entriesResult, medalsResult, awardsResult, athleticsResult]) if (result.error) throw result.error;
  const entryIds = (athleticsResult.data || []).map(e => e.id);
  const performancesResult = entryIds.length ? await supabase.from('game_athletics_performances')
    .select('id,entry_id,performance,position,is_games_record,is_personal_best,verified_at')
    .in('entry_id', entryIds).not('verified_at', 'is', null) : { data: [] };
  if (performancesResult.error) throw performancesResult.error;
  const athleteByEntry = new Map((athleticsResult.data || []).map(e => [e.id, e]));
  const games = new Map((gamesResult.data || []).map(g => [g.id, g]));
  const history = athletes.filter(a => games.has(a.game_id)).map(a => ({
    ...a, game: games.get(a.game_id),
    sports: [...new Set((entriesResult.data || []).filter(e => e.athlete_id === a.id).map(e => e.game_sports?.name).filter(Boolean))],
    medals: (medalsResult.data || []).filter(m => m.athlete_id === a.id),
    awards: (awardsResult.data || []).filter(x => x.athlete_id === a.id),
    performances: (performancesResult.data || []).filter(p => athleteByEntry.get(p.entry_id)?.athlete_id === a.id)
      .map(p => ({ ...p, discipline: athleteByEntry.get(p.entry_id)?.game_athletics_disciplines?.name })),
  }));
  const gatigIds = history.filter(a => a.game.slug === 'gatig-2026').map(a => a.id);
  if (gatigIds.length) {
    const [basketball, volleyball] = await Promise.all([
      supabase.from('gatig_basketball_leaderboard_v2').select('player_id,points,rebounds,assists,matches_played').in('player_id', gatigIds),
      supabase.from('gatig_volleyball_leaderboard_v1').select('player_id,kills,aces,blocks,matches_played').in('player_id', gatigIds),
    ]);
    if (basketball.error) throw basketball.error;
    if (volleyball.error) throw volleyball.error;
    for (const row of history) {
      row.basketball = (basketball.data || []).filter(x => x.player_id === row.id);
      row.volleyball = (volleyball.data || []).filter(x => x.player_id === row.id);
    }
  }
  return history;
}

export default function AthleteGamesHistory({ sportPersonId }) {
  const { data: history = [], isError } = useQuery({
    queryKey: ['athlete-games-history', sportPersonId],
    queryFn: () => loadGamesHistory(sportPersonId),
    enabled: !!sportPersonId,
    staleTime: 60000,
  });
  if (!sportPersonId) return null;
  if (!history.length && !isError) return <><WaugAthleteStatistics sportPersonId={sportPersonId} dark/><WaugHonours key={sportPersonId} personId={sportPersonId} dark/></>;
  return <><WaugAthleteStatistics sportPersonId={sportPersonId} dark/><WaugHonours key={sportPersonId} personId={sportPersonId} dark/><section className="mt-8 rounded-2xl border border-white/10 bg-white/[.03] p-5">
    <h2 className="text-xl font-black">Games history</h2>
    <p className="mt-2 text-sm text-white/45">Sport entries and verified results are shown separately from match appearances.</p>
    {isError ? <p className="mt-4 text-sm text-amber-300">Games history could not be loaded.</p> :
      <div className="mt-4 grid gap-3 md:grid-cols-2">{history.map(a => <article key={a.id} className="rounded-xl border border-white/10 p-4">
        <h3 className="font-bold">{a.game.name}</h3>
        <p className="mt-1 text-sm text-white/50">{a.sports.length ? a.sports.join(', ') : 'Sport entry pending'}</p>
        <p className="mt-2 text-xs text-white/45">{a.medals.length} verified athlete-linked medal{a.medals.length === 1 ? '' : 's'}</p>
        {a.awards.length > 0 && <p className="mt-2 text-xs text-white/65">Awards: {a.awards.map(x => x.award_label).join(', ')}</p>}
        {a.performances.length > 0 && <div className="mt-2 text-xs text-white/65">{a.performances.map(p => <p key={p.id}>{p.discipline || 'Athletics'}: {p.performance || 'Result recorded'}{p.position ? `, position ${p.position}` : ''}</p>)}</div>}
        {a.basketball?.length > 0 && <p className="mt-2 text-xs text-white/65">Basketball: {a.basketball.reduce((n, x) => n + Number(x.points || 0), 0)} points, {a.basketball.reduce((n, x) => n + Number(x.matches_played || 0), 0)} matches</p>}
        {a.volleyball?.length > 0 && <p className="mt-2 text-xs text-white/65">Volleyball: {a.volleyball.reduce((n, x) => n + Number(x.kills || 0), 0)} kills, {a.volleyball.reduce((n, x) => n + Number(x.matches_played || 0), 0)} matches</p>}
        {a.game.slug === 'waug-2026' && <Link className="mt-3 inline-block text-sm text-[#BFFE00]" to={`/waug2026/athletes/${a.id}`}>View Games record</Link>}{a.game.slug === 'gatig-2026' && <Link className="mt-3 inline-block text-sm text-[#BFFE00]" to={`/gatig/athlete/${a.id}`}>View Games record</Link>}
      </article>)}</div>}
  </section></>;
}
