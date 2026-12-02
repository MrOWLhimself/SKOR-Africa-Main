import { skor } from '@/api/skorClient';

const safe = async (promise, fallback = null) => {
  try { return await promise; } catch (error) { console.warn('[singleMatchBridge]', error?.message || error); return fallback; }
};

const normalizeDate = (dateTime) => {
  if (!dateTime) return { match_date: '', match_time: '' };
  const raw = String(dateTime);
  if (raw.includes('T')) {
    const [date, time = ''] = raw.split('T');
    return { match_date: date, match_time: time.slice(0, 5) };
  }
  return { match_date: raw.slice(0, 10), match_time: raw.slice(11, 16) };
};

export const toUnifiedStatus = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'live') return 'Live';
  if (s === 'completed' || s === 'full time' || s === 'finished') return 'Completed';
  return 'Scheduled';
};

export const toSingleStatus = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'live') return 'live';
  if (s === 'completed' || s === 'full time' || s === 'finished') return 'completed';
  return 'upcoming';
};

export function buildUnifiedMatchPayload(event = {}, user = null) {
  const { match_date, match_time } = normalizeDate(event.kickoff_datetime || event.match_date);
  return {
    tournament_id: event.tournament_id || event.id || '',
    competition_id: event.competition_id || '',
    season_id: event.season_id || '',
    match_mode: event.match_mode || 'single',
    source_type: 'single_match',
    single_match_event_id: event.id || event.single_match_event_id || '',
    event_slug: event.event_slug || '',
    event_name: event.event_name || `${event.home_team_name || 'Home'} vs ${event.away_team_name || 'Away'}`,
    home_team_id: event.home_team_id || event.home_club_id || '',
    away_team_id: event.away_team_id || event.away_club_id || '',
    home_club_id: event.home_club_id || event.home_team_id || '',
    away_club_id: event.away_club_id || event.away_team_id || '',
    home_team_name: event.home_team_name || 'Home',
    away_team_name: event.away_team_name || 'Away',
    home_score: Number(event.home_score || 0),
    away_score: Number(event.away_score || 0),
    status: toUnifiedStatus(event.status),
    match_date,
    match_time,
    venue: event.venue_name || event.venue || '',
    city: event.venue_city || '',
    state: event.venue_state || '',
    sport: event.sport || 'Football',
    stage: 'Single Match',
    round_name: event.event_type || 'Single Match',
    info: event.description || '',
    description: event.description || '',
    banner_url: event.banner_url || '',
    poster_url: event.poster_url || '',
    accent_color: event.accent_color || '#BFFE00',
    livestream_link: event.livestream_link || '',
    ticket_link: event.ticket_link || '',
    is_public: event.is_public !== false,
    organizer_email: event.organizer_email || user?.email || '',
    organizer_id: event.organizer_id || user?.id || '',
    match_minute: Number(event.match_minute || 0),
    match_period: event.match_period || (toUnifiedStatus(event.status) === 'Completed' ? 'Full Time' : '1st Half'),
    man_of_match_name: event.man_of_match_name || '',
    man_of_match_player_id: event.man_of_match_player_id || '',
    post_match_report: event.post_match_report || '',
  };
}

export async function ensureUnifiedMatchForSingleEvent(event = {}, user = null) {
  if (!event?.id || !skor.entities.Match) throw new Error('Single match ID is required.');
  if (event.match_id) {
    const existing = await safe(skor.entities.Match.filter({ id: event.match_id }).then(r => r?.[0] || null), null);
    if (existing?.id) return existing;
  }
  const bySingle = await safe(skor.entities.Match.filter({ single_match_event_id: event.id }).then(r => r?.[0] || null), null);
  if (bySingle?.id) {
    if (!event.match_id && skor.entities.SingleMatchEvent?.update) {
      await safe(skor.entities.SingleMatchEvent.update(event.id, { match_id: bySingle.id }), null);
    }
    return bySingle;
  }
  // The database creates the canonical match and sport binding atomically with
  // SingleMatchEvent. An older event can be reconciled by its owner on update.
  const refreshed = await skor.entities.SingleMatchEvent.get(event.id);
  if (refreshed?.match_id) {
    const linked = await skor.entities.Match.get(refreshed.match_id);
    if (linked?.id) return linked;
  }
  throw new Error('Match Center setup is incomplete. Please refresh and try again.');
}

export async function syncSingleEventToUnifiedMatch(event = {}, updates = {}, user = null) {
  const current = { ...event, ...updates };
  const match = await ensureUnifiedMatchForSingleEvent(current, user);
  return match;
}

export async function updateSingleMatchBoth(event = {}, updates = {}, user = null) {
  if (!event?.id) return null;
  const updated = await skor.entities.SingleMatchEvent.update(event.id, updates);
  await ensureUnifiedMatchForSingleEvent(updated || { ...event, ...updates }, user);
  return updated;
}

export function buildMainMatchEventFromSingle(event = {}, eventForm = {}) {
  const isHome = eventForm.team_side === 'home';
  const teamName = isHome ? event.home_team_name : event.away_team_name;
  const teamId = isHome ? (event.home_team_id || event.home_club_id) : (event.away_team_id || event.away_club_id);
  const linkedMatchId = event.match_id || event.id;
  return {
    match_id: linkedMatchId,
    tournament_id: event.tournament_id || event.id,
    competition_id: event.competition_id || '',
    season_id: event.season_id || '',
    event_type: eventForm.event_type,
    player_name: eventForm.player_name,
    team_side: eventForm.team_side,
    team_id: teamId || '',
    player_id: eventForm.player_id || '',
    profile_id: eventForm.profile_id || eventForm.player_id || '',
    related_player_id: eventForm.related_player_id || '',
    related_profile_id: eventForm.related_profile_id || eventForm.related_player_id || '',
    team_name: teamName || '',
    minute: parseInt(eventForm.minute) || 0,
    related_player_name: eventForm.related_player_name || null,
    status: 'approved',
    source_type: 'single_match',
    single_match_event_id: event.id,
  };
}

export async function createUnifiedLineupFromSingle(event = {}, player = {}) {
  const match = await ensureUnifiedMatchForSingleEvent(event);
  const singlePayload = {
    event_id: event.id,
    match_id: match?.id || event.match_id || '',
    ...player,
    jersey_number: parseInt(player.jersey_number) || null,
  };
  const singleLineup = await skor.entities.SingleMatchLineup.create(singlePayload);

  // A database trigger mirrors the saved row into match_lineup_players using
  // the same ID, including later edits and deletions.
  return singleLineup;
}
