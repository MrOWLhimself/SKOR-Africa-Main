import { skor } from '@/api/skorClient';

function unwrapRpc(result, fallback) {
  if (result?.error) throw result.error;
  return result?.data ?? fallback ?? null;
}

async function sharedOperation(matchId, operation, payload = {}) {
  return unwrapRpc(await skor.supabase.rpc('shared_match_operation_v1', {
    p_match_id: matchId,
    p_operation: operation,
    p_payload: { ...payload, mutation_id: payload.mutation_id || globalThis.crypto.randomUUID() },
  }));
}

const LINEUP_READY = new Set(['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'LOCKED', 'FINALIZED', 'MATCH_STARTED']);

/** Football matches in a competition: names of teams with no submitted lineup (empty list = ready, or check not applicable). */
export async function teamsWithoutLineup(matchId) {
  const { data: m } = await skor.supabase.from('matches').select('id,tournament_id,home_team_id,away_team_id,home_team_name,away_team_name,waug_event_id').eq('id', matchId).maybeSingle();
  if (!m?.tournament_id || m.waug_event_id) return [];
  const { data: t } = await skor.supabase.from('tournaments').select('sport').eq('id', m.tournament_id).maybeSingle();
  if (!['football', 'soccer', 'futsal'].includes(String(t?.sport || 'football').toLowerCase())) return [];
  const { data: subs } = await skor.supabase.from('match_lineup_submissions').select('team_id,status').eq('match_id', matchId);
  const ready = new Set((subs || []).filter((s) => LINEUP_READY.has(String(s.status || '').toUpperCase())).map((s) => s.team_id));
  return [[m.home_team_id, m.home_team_name], [m.away_team_id, m.away_team_name]].filter(([id]) => id && !ready.has(id)).map(([, name]) => name || 'A team');
}

/**
 * Kick-off. Both teams should have submitted a lineup first (it drives minutes, ratings and stats).
 * Without one, the organiser must give a reason to start anyway; the reason is recorded in the lineup history.
 * Pass { overrideReason } to skip the prompt (e.g. from a custom dialog).
 */
export async function startCoreMatch(matchId, { overrideReason = null } = {}) {
  let missing = [];
  try { missing = await teamsWithoutLineup(matchId); } catch { missing = []; } // never block kick-off on a failed check
  if (missing.length) {
    const reason = overrideReason ?? (typeof globalThis.prompt === 'function'
      ? globalThis.prompt(`${missing.join(' and ')} ${missing.length === 1 ? 'has' : 'have'} not submitted a lineup.\n\nWithout lineups, players get no minutes, ratings or appearances. Enter the physical team sheet first if you can.\n\nTo start anyway, type the reason (it is recorded):`, '')
      : null);
    if (!reason || reason.trim().length < 3) throw new Error('Kick-off cancelled: both lineups are needed, or give a reason to start without them.');
    try { await skor.supabase.rpc('skor_log_kickoff_without_lineups', { p_match_id: matchId, p_reason: reason.trim() }); } catch { /* logging must not block kick-off */ }
  }
  return sharedOperation(matchId, 'start');
}

export async function changeCoreMatchPeriod(matchId, period, minute = null, second = 0) {
  return sharedOperation(matchId, 'period', { period, minute, second });
}

export async function recordCoreMatchEvent(payload) {
  return sharedOperation(payload.match_id, 'event', {
    team_id: payload.team_id || null,
    tournament_player_id: payload.tournament_player_id || payload.player_id || null,
    player_name: payload.player_name || null,
    related_tournament_player_id: payload.related_tournament_player_id || payload.related_player_id || null,
    related_player_name: payload.related_player_name || null,
    event_type: payload.event_type,
    minute: Number(payload.minute || 0),
    second: Number(payload.event_second || 0),
    metadata: { ...(payload.metadata || {}), client_source: 'SHARED_MATCH_CENTRE' },
    mutation_id: payload.mutation_id || payload.idempotency_key,
  });
}

export async function finishCoreMatch(matchId) {
  return sharedOperation(matchId, 'finish');
}

export async function assignCoreReferee(matchId, refereeProfileId = null) {
  return unwrapRpc(await skor.supabase.rpc('core_assign_referee_v1', {
    p_match_id: matchId,
    p_referee_profile_id: refereeProfileId || null,
  }));
}

export async function reopenCoreMatch(matchId) {
  return sharedOperation(matchId, 'reopen');
}

export async function setCoreMatchResult(matchId, homeScore, awayScore, status = 'Completed', options = {}) {
  const homePens = options.homePenaltyScore;
  const awayPens = options.awayPenaltyScore;
  if (homePens != null && awayPens != null) {
    if (Number(homeScore) !== Number(awayScore)) throw new Error('Penalty scores can only be entered when the match score is level.');
    if (Number(homePens) === Number(awayPens)) throw new Error('A penalty shootout must have a winner.');
  }
  return sharedOperation(matchId, 'result', {
    home_score: Number(homeScore || 0),
    away_score: Number(awayScore || 0),
    home_penalty_score: homePens == null ? null : Number(homePens),
    away_penalty_score: awayPens == null ? null : Number(awayPens),
  });
}

export async function configureCoreMatchTiming(matchId, halfMinutes) {
 return sharedOperation(matchId, "timing", {half_minutes:Number(halfMinutes)});
}

/** Set Result editor: adds a goal, card or substitution to a match that is not live (before kick-off, paper results, corrections after full time). */
export async function recordResultEvent(e) {
  const { data, error } = await skor.supabase.rpc('core_record_result_event_v1', {
    p_match_id: e.match_id, p_team_id: e.team_id || null,
    p_tournament_player_id: e.tournament_player_id || null, p_player_name: e.player_name || null,
    p_related_tournament_player_id: e.related_tournament_player_id || null, p_related_player_name: e.related_player_name || null,
    p_event_type: e.event_type, p_minute: Number(e.minute) || 0, p_second: 0,
    p_metadata: e.metadata || {}, p_mutation_id: globalThis.crypto.randomUUID(),
  });
  if (error) throw error;
  return data;
}

/** Organiser: put a started or played match back on the schedule (result and events cleared, copy kept in the audit log). */
export async function returnMatchToSchedule(matchId, reason) {
  const { data, error } = await skor.supabase.rpc('core_return_match_to_schedule_v1', { p_match_id: matchId, p_reason: reason });
  if (error) throw error;
  return data;
}
