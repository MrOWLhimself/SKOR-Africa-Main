import { supabase } from '@/lib/supabase';

export async function getTournamentPlayerLedger(tournamentId) {
  if (!tournamentId) return [];
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from('player_match_records')
      .select('record_key,match_id,team_id,tournament_player_id,profile_id,player_name,appearance_confirmed,goals,assists,yellow_cards,red_cards,clean_sheet,player_of_match,penalties_scored,penalties_missed,rating,minutes_played,verification_status')
      .eq('tournament_id', tournamentId).neq('verification_status', 'disputed')
      .order('record_key').range(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const players = new Map();
  for (const row of rows) {
    const id = row.profile_id || (row.tournament_player_id ? `registration:${row.tournament_player_id}` : null);
    if (!id) continue;
    const entry = players.get(id) || { id, profile_id: row.profile_id, tournament_player_id: row.tournament_player_id, display_name: row.player_name, team_id: row.team_id, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, clean_sheets: 0, motm_awards: 0, penalties_scored: 0, penalties_missed: 0, appearances: 0, minutes_played: 0, matches: new Set() };
    for (const field of ['goals', 'assists', 'yellow_cards', 'red_cards', 'penalties_scored', 'penalties_missed']) entry[field] += Number(row[field]) || 0;
    if (row.appearance_confirmed) {
      entry.matches.add(row.match_id);
      entry.minutes_played += Number(row.minutes_played) || 0;
      if (row.clean_sheet) entry.clean_sheets++;
      if (row.player_of_match) entry.motm_awards++;
    }
    players.set(id, entry);
  }
  const seasonRows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from('player_season_statistics_unified').select('*').eq('tournament_id', tournamentId).order('profile_id').range(offset, offset + 999);
    if (error) throw error;
    seasonRows.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  const result = new Map([...players.values()].map(({ matches, ...player }) => [player.id, { ...player, appearances: matches.size }]));
  for (const row of seasonRows || []) result.set(row.profile_id, { ...result.get(row.profile_id), ...row, id: row.profile_id });
  return [...result.values()];
}
