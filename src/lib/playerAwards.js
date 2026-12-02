import { supabase } from '@/lib/supabase';

export function mergePlayerAwards(honours = [], matches = [], records = [], tournaments = []) {
  const tournamentMap = new Map(tournaments.map(t => [t.id, t]));
  const awards = honours.filter(h => h.verified === true && !['season_champion', 'champion', 'winner'].includes(h.record_type)).map(h => ({
    id: `honour-${h.id}`, title: h.title || h.record_type?.replaceAll('_', ' ') || 'Individual award',
    competition: h.competition_name || tournamentMap.get(h.tournament_id)?.name || 'Competition award',
    season: h.season_name || h.season_year, date: h.season_end_date || h.created_at,
    href: h.tournament_id ? `/tournament?id=${h.tournament_id}` : null,
  }));
  const matchMap = new Map(matches.filter(m => ['completed', 'ended', 'finished', 'ft', 'full time'].includes(String(m.status).toLowerCase())).map(m => [m.id, m]));
  for (const r of records) {
    if (r.player_of_match === true && ['verified', 'organizer_confirmed'].includes(r.verification_status) && !matchMap.has(r.match_id)) matchMap.set(r.match_id, { id: r.match_id, tournament_id: r.tournament_id });
  }
  for (const m of matchMap.values()) awards.push({ id: `match-${m.id}`, title: 'Man of the Match', competition: tournamentMap.get(m.tournament_id)?.name || 'Match award', season: m.home_team_name && m.away_team_name ? `${m.home_team_name} vs ${m.away_team_name}` : null, date: m.match_date, href: `/match?id=${m.id}` });
  return [...new Map(awards.map(a => [a.id, a])).values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

export async function getPlayerAwards(profileId) {
  const read = async query => { const { data, error } = await query; if (error) throw error; return data || []; };
  const players = await read(supabase.from('tournament_players').select('id').eq('profile_id', profileId));
  const ids = [...new Set([profileId, ...players.map(p => p.id)])];
  const [byProfile, byPlayer, matches, records] = await Promise.all([
    read(supabase.from('competition_hall_of_fames').select('*').eq('profile_id', profileId).eq('verified', true)),
    read(supabase.from('competition_hall_of_fames').select('*').in('player_id', ids).eq('verified', true)),
    read(supabase.from('matches').select('id,tournament_id,status,match_date,home_team_name,away_team_name').in('man_of_match_player_id', ids)),
    read(supabase.from('player_match_records').select('match_id,tournament_id,player_of_match,verification_status').eq('profile_id', profileId).eq('player_of_match', true)),
  ]);
  const honours = [...byProfile, ...byPlayer];
  const tournamentIds = [...new Set([...honours, ...matches, ...records].map(r => r.tournament_id).filter(Boolean))];
  const tournaments = tournamentIds.length ? await read(supabase.from('tournaments').select('id,name').in('id', tournamentIds)) : [];
  return mergePlayerAwards(honours, matches, records, tournaments);
}
