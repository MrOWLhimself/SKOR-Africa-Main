import { supabase } from '@/lib/supabase';

const call = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
};

/** Every athlete across all sports (server-side, paged). */
export const getPlayersDirectory = ({ sport = null, search = '', sort = 'apps', limit = 48, offset = 0 } = {}) =>
  call('skor_players_directory', { p_sport: sport || null, p_search: search || null, p_sort: sort, p_limit: limit, p_offset: offset });

/** Referees and match officials of one competition. */
export const getCompetitionOfficials = (tournamentId) => call('skor_competition_officials', { p_tournament_id: tournamentId });

/** Every match official on SKOR, optionally for one sport. */
export const getOfficialsDirectory = ({ sport = null, search = '' } = {}) =>
  call('skor_officials_directory', { p_sport: sport || null, p_search: search || null });

/** Official Player of the Week (chosen with the Team of the Week), latest first. */
export const getLatestPotw = (tournamentId = null, limit = 6) => call('skor_latest_potw', { p_tournament_id: tournamentId, p_limit: limit });

export const SPORT_LABEL = (s) => String(s || '').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Sport';

/** What to show on an athlete card for each sport. */
export function athleteStats(p) {
  const sport = String(p.sport || '').toLowerCase();
  if (sport === 'football' || sport === 'futsal') {
    return [[p.goals || 0, 'Goals'], [p.assists || 0, 'Assists'], [p.apps || 0, 'Apps']];
  }
  return [[p.apps || 0, sport === 'scrabble' || sport === 'chess' ? 'Games' : 'Matches'], [p.competitions || 0, p.competitions === 1 ? 'Competition' : 'Competitions'], [p.motm || 0, 'MVP awards']];
}

export const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
