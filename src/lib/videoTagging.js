// Analyst tagging from match video. Tags are analysis events (source ANALYST_VIDEO): they feed player stats, maps and
// ratings, never change the official result, and keep the video second so they double as a labelled dataset.
import { supabase } from '@/lib/supabase';

const call = async (name, params) => { const { data, error } = await supabase.rpc(name, params); if (error) throw error; return data; };

// key shortcut, label, analysis code, outcome, tone
export const VIDEO_ACTIONS = [
  { key: 'q', label: 'Pass ✓', code: 'PASS', outcome: 'COMPLETED', group: 'Passing', tone: 'good' },
  { key: 'w', label: 'Pass ✗', code: 'PASS', outcome: 'INCOMPLETE', group: 'Passing', tone: 'bad' },
  { key: 'e', label: 'Key pass', code: 'CHANCE_CREATED', group: 'Passing', tone: 'good' },
  { key: 'r', label: 'Cross ✓', code: 'CROSS', outcome: 'COMPLETED', group: 'Passing', tone: 'good' },
  { key: 't', label: 'Cross ✗', code: 'CROSS', outcome: 'INCOMPLETE', group: 'Passing', tone: 'bad' },
  { key: 'a', label: 'Shot on target', code: 'SHOT', outcome: 'SAVED', group: 'Shooting', tone: 'good' },
  { key: 's', label: 'Shot off target', code: 'SHOT', outcome: 'OFF_TARGET', group: 'Shooting', tone: 'bad' },
  { key: 'd', label: 'Shot blocked', code: 'SHOT', outcome: 'BLOCKED', group: 'Shooting', tone: 'warn' },
  { key: 'f', label: 'Shot → goal', code: 'SHOT', outcome: 'GOAL', group: 'Shooting', tone: 'good' },
  { key: 'g', label: 'Dribble ✓', code: 'DRIBBLE', outcome: 'SUCCESSFUL', group: 'Ball carrying', tone: 'good' },
  { key: 'h', label: 'Dribble ✗', code: 'DRIBBLE', outcome: 'UNSUCCESSFUL', group: 'Ball carrying', tone: 'bad' },
  { key: 'j', label: 'Progressive carry', code: 'PROGRESSIVE_CARRY', group: 'Ball carrying', tone: 'info' },
  { key: 'k', label: 'Ball lost', code: 'POSSESSION_LOSS', group: 'Ball carrying', tone: 'bad' },
  { key: 'z', label: 'Tackle ✓', code: 'TACKLE', outcome: 'WON', group: 'Defending', tone: 'good' },
  { key: 'x', label: 'Tackle ✗', code: 'TACKLE', outcome: 'LOST', group: 'Defending', tone: 'bad' },
  { key: 'c', label: 'Interception', code: 'INTERCEPTION', group: 'Defending', tone: 'good' },
  { key: 'v', label: 'Recovery', code: 'RECOVERY', group: 'Defending', tone: 'good' },
  { key: 'b', label: 'Clearance', code: 'CLEARANCE', group: 'Defending', tone: 'info' },
  { key: 'n', label: 'Block', code: 'BLOCK', group: 'Defending', tone: 'info' },
  { key: 'm', label: 'Duel ✓', code: 'GROUND_DUEL', outcome: 'WON', group: 'Duels', tone: 'good' },
  { key: ',', label: 'Duel ✗', code: 'GROUND_DUEL', outcome: 'LOST', group: 'Duels', tone: 'bad' },
  { key: '.', label: 'Aerial ✓', code: 'AERIAL_DUEL', outcome: 'WON', group: 'Duels', tone: 'good' },
  { key: '/', label: 'Aerial ✗', code: 'AERIAL_DUEL', outcome: 'LOST', group: 'Duels', tone: 'bad' },
  { key: 'y', label: 'Save', code: 'SAVE', group: 'Goalkeeper', tone: 'good' },
  { key: 'u', label: 'Catch', code: 'CATCH', group: 'Goalkeeper', tone: 'info' },
  { key: 'i', label: 'Punch', code: 'PUNCH', group: 'Goalkeeper', tone: 'info' },
  { key: 'o', label: 'Foul won', code: 'FOUL_WON', group: 'Other', tone: 'info' },
];
export const ACTION_GROUPS = [...new Set(VIDEO_ACTIONS.map((a) => a.group))];

/**
 * Video second -> match clock (seconds), using where kick-off and (optionally) the second half start in the video.
 * Returns { clock, period, beforeKickoff, halfTime }.
 */
export function videoToClock(videoSeconds, video) {
  const t = Math.max(0, Number(videoSeconds) || 0), ko = Number(video?.kickoff_seconds) || 0;
  const sh = video?.second_half_seconds == null ? null : Number(video.second_half_seconds);
  const halfMin = Number(video?.half_minutes) || 45;
  if (t < ko) return { clock: 0, period: 'FIRST_HALF', beforeKickoff: true, halfTime: false };
  if (sh != null && t >= sh) return { clock: halfMin * 60 + (t - sh), period: 'SECOND_HALF', beforeKickoff: false, halfTime: false };
  const clock = t - ko;
  if (sh != null) {
    // Between kick-off and the second half: first half, unless far past the half length (then it is the half-time break).
    return { clock, period: 'FIRST_HALF', beforeKickoff: false, halfTime: clock > halfMin * 60 + 10 * 60 };
  }
  // No second-half time saved: assume the video ran straight through.
  return { clock, period: clock < halfMin * 60 ? 'FIRST_HALF' : 'SECOND_HALF', beforeKickoff: false, halfTime: false };
}
export const clockLabel = (clock) => `${Math.floor(clock / 60)}:${String(Math.floor(clock % 60)).padStart(2, '0')}`;

export function recordVideoTag({ matchId, teamId, playerId, action, clock, period, videoSeconds, zone = null }) {
  return call('phase6_record_analysis_event', {
    p_match_id: matchId, p_team_id: teamId, p_player_id: playerId, p_event_code: action.code, p_outcome: action.outcome || null,
    p_qualifiers: [], p_related_player_id: null, p_minute: Math.floor(clock / 60), p_second: Math.floor(clock % 60), p_period: period,
    p_x: zone ? Number(zone.x.toFixed(2)) : null, p_y: zone ? Number(zone.y.toFixed(2)) : null,
    p_idempotency_key: globalThis.crypto.randomUUID(),
    p_metadata: { client: 'SKOR_VIDEO_TAGGER', video_seconds: Math.round(Number(videoSeconds) * 10) / 10, zone: zone?.id || null },
    p_source: 'ANALYST_VIDEO',
  });
}
export const deleteVideoTag = (id) => call('phase6_delete_analysis_event', { p_event_id: id, p_reason: 'Removed by analyst (video tagging)' });
export const recentTags = (matchId) => call('phase6_get_recent_analysis_events', { p_match_id: matchId, p_limit: 200, p_before: null });
export const refreshMatchStats = (matchId) => call('skor_refresh_match_analysis_stats', { p_match_id: matchId });
export const officialLineup = (matchId) => call('get_official_locked_lineup', { p_match_id: matchId });
