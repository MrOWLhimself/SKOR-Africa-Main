// SKOR Match Desk (admin preview): event catalogue, possession maths and capture calls.
// Official events (score, cards, substitutions, shots) use the same recorder as the Match Centre and its rules.
// Analysis events (passes, duels, tackles...) go to the analysis engine and never change the score.
import { supabase } from '@/lib/supabase';
import { dropQueued, flushOutbox, outboxRpcParams, queueEvent, shouldQueue } from './eventOutbox.js';

// kind: 'official' (match_events) | 'analysis' (match_analysis_events)
// gain: recording it for a team gives that team the ball (auto possession).  sticky: stays armed after recording.
// verify: confirm before recording (changes the official record).  team: no player needed.  pair: needs a second player.
export const EVENTS = [
  // Possession
  { key: 'pass_ok', label: 'Pass completed', group: 'Possession', tone: 'good', kind: 'analysis', code: 'PASS', outcome: 'COMPLETED', gain: true, sticky: true, simple: true },
  { key: 'pass_bad', label: 'Pass failed', group: 'Possession', tone: 'bad', kind: 'analysis', code: 'PASS', outcome: 'INCOMPLETE', sticky: true, simple: true },
  { key: 'dribble_ok', label: 'Dribble won', group: 'Possession', tone: 'good', kind: 'analysis', code: 'DRIBBLE', outcome: 'SUCCESSFUL', gain: true },
  { key: 'dribble_bad', label: 'Dribble lost', group: 'Possession', tone: 'bad', kind: 'analysis', code: 'DRIBBLE', outcome: 'UNSUCCESSFUL' },
  { key: 'carry', label: 'Carry', group: 'Possession', tone: 'info', kind: 'analysis', code: 'CARRY', gain: true },
  { key: 'prog_carry', label: 'Progressive carry', group: 'Possession', tone: 'info', kind: 'analysis', code: 'PROGRESSIVE_CARRY', gain: true },
  { key: 'ball_loss', label: 'Ball loss', group: 'Possession', tone: 'bad', kind: 'analysis', code: 'POSSESSION_LOSS' },
  // Attack
  { key: 'goal', label: 'Goal', group: 'Attack', tone: 'good', kind: 'official', type: 'goal', verify: true, simple: true },
  { key: 'fk_goal', label: 'Free-kick goal', group: 'Attack', tone: 'good', kind: 'official', type: 'goal', meta: { goal_type: 'free_kick', set_piece: 'direct_free_kick' }, verify: true, simple: true },
  { key: 'own_goal', label: 'Own goal', group: 'Attack', tone: 'bad', kind: 'official', type: 'own_goal', verify: true, simple: true },
  { key: 'pen_goal', label: 'Penalty scored', group: 'Attack', tone: 'good', kind: 'official', type: 'penalty_goal', verify: true, simple: true },
  { key: 'pen_miss', label: 'Penalty missed', group: 'Attack', tone: 'warn', kind: 'official', type: 'penalty_miss', verify: true, simple: true },
  { key: 'shot_on', label: 'Shot on target', group: 'Attack', tone: 'good', kind: 'official', type: 'shot_on_target', gain: true, simple: true },
  { key: 'shot_off', label: 'Shot off target', group: 'Attack', tone: 'bad', kind: 'official', type: 'shot_off_target', gain: true, simple: true },
  { key: 'shot_blocked', label: 'Shot blocked', group: 'Attack', tone: 'warn', kind: 'official', type: 'shot_blocked', gain: true },
  { key: 'big_chance', label: 'Big chance created', group: 'Attack', tone: 'good', kind: 'official', type: 'big_chance_created', gain: true, simple: true },
  { key: 'big_chance_missed', label: 'Big chance missed', group: 'Attack', tone: 'bad', kind: 'official', type: 'big_chance_missed', gain: true, simple: true },
  { key: 'pen_won', label: 'Penalty won', group: 'Attack', tone: 'good', kind: 'official', type: 'penalty_won', gain: true, simple: true },
  { key: 'woodwork', label: 'Hit the woodwork', group: 'Attack', tone: 'warn', kind: 'official', type: 'hit_woodwork', gain: true },
  { key: 'key_pass', label: 'Key pass', group: 'Attack', tone: 'good', kind: 'analysis', code: 'CHANCE_CREATED', gain: true },
  { key: 'cross_ok', label: 'Cross completed', group: 'Attack', tone: 'good', kind: 'analysis', code: 'CROSS', outcome: 'COMPLETED', gain: true },
  { key: 'cross_bad', label: 'Cross failed', group: 'Attack', tone: 'bad', kind: 'analysis', code: 'CROSS', outcome: 'INCOMPLETE' },
  { key: 'touch_box', label: 'Touch in box', group: 'Attack', tone: 'info', kind: 'analysis', code: 'TOUCH_IN_BOX', gain: true },
  { key: 'foul_won', label: 'Foul won', group: 'Attack', tone: 'info', kind: 'analysis', code: 'FOUL_WON', gain: true },
  { key: 'offside', label: 'Offside', group: 'Attack', tone: 'warn', kind: 'official', type: 'offside', simple: true },
  { key: 'corner', label: 'Corner', group: 'Attack', tone: 'info', kind: 'official', type: 'corner', team: true, gain: true, simple: true },
  // Defence
  { key: 'tackle_ok', label: 'Tackle won', group: 'Defence', tone: 'good', kind: 'analysis', code: 'TACKLE', outcome: 'WON', gain: true },
  { key: 'tackle_bad', label: 'Tackle lost', group: 'Defence', tone: 'bad', kind: 'analysis', code: 'TACKLE', outcome: 'LOST' },
  { key: 'interception', label: 'Interception', group: 'Defence', tone: 'good', kind: 'analysis', code: 'INTERCEPTION', gain: true },
  { key: 'recovery', label: 'Recovery', group: 'Defence', tone: 'good', kind: 'analysis', code: 'RECOVERY', gain: true },
  { key: 'clearance', label: 'Clearance', group: 'Defence', tone: 'info', kind: 'analysis', code: 'CLEARANCE' },
  { key: 'block', label: 'Block', group: 'Defence', tone: 'info', kind: 'analysis', code: 'BLOCK' },
  { key: 'pressure', label: 'Pressure', group: 'Defence', tone: 'info', kind: 'analysis', code: 'PRESSURE', outcome: 'SUCCESSFUL' },
  { key: 'aerial_ok', label: 'Aerial won', group: 'Defence', tone: 'good', kind: 'analysis', code: 'AERIAL_DUEL', outcome: 'WON' },
  { key: 'aerial_bad', label: 'Aerial lost', group: 'Defence', tone: 'bad', kind: 'analysis', code: 'AERIAL_DUEL', outcome: 'LOST' },
  { key: 'duel_ok', label: 'Duel won', group: 'Defence', tone: 'good', kind: 'analysis', code: 'GROUND_DUEL', outcome: 'WON', gain: true },
  { key: 'duel_bad', label: 'Duel lost', group: 'Defence', tone: 'bad', kind: 'analysis', code: 'GROUND_DUEL', outcome: 'LOST' },
  { key: 'last_man', label: 'Last-man action', group: 'Defence', tone: 'good', kind: 'analysis', code: 'LAST_MAN_ACTION' },
  { key: 'pen_conceded', label: 'Penalty conceded', group: 'Defence', tone: 'bad', kind: 'official', type: 'penalty_conceded', simple: true },
  { key: 'gl_clear', label: 'Goal-line clearance', group: 'Defence', tone: 'good', kind: 'official', type: 'goal_line_clearance' },
  { key: 'err_shot', label: 'Error led to shot', group: 'Defence', tone: 'bad', kind: 'official', type: 'error_lead_to_shot' },
  { key: 'err_goal', label: 'Error led to goal', group: 'Defence', tone: 'bad', kind: 'official', type: 'error_lead_to_goal' },
  // Goalkeeping
  { key: 'gk_save', label: 'Goalkeeper save', group: 'Goalkeeping', tone: 'info', kind: 'official', type: 'goalkeeper_save', gain: true, simple: true },
  { key: 'pen_save', label: 'Penalty saved', group: 'Goalkeeping', tone: 'good', kind: 'official', type: 'penalty_saved', gain: true, simple: true },
  { key: 'gk_catch', label: 'Catch', group: 'Goalkeeping', tone: 'info', kind: 'analysis', code: 'CATCH', gain: true },
  { key: 'gk_punch', label: 'Punch', group: 'Goalkeeping', tone: 'info', kind: 'analysis', code: 'PUNCH' },
  { key: 'gk_claim', label: 'High claim', group: 'Goalkeeping', tone: 'info', kind: 'analysis', code: 'HIGH_CLAIM', gain: true },
  // Discipline
  { key: 'foul', label: 'Foul', group: 'Discipline', tone: 'warn', kind: 'official', type: 'foul', simple: true },
  { key: 'yellow', label: 'Yellow card', group: 'Discipline', tone: 'warn', kind: 'official', type: 'yellow_card', verify: true, simple: true },
  { key: 'red', label: 'Red card', group: 'Discipline', tone: 'bad', kind: 'official', type: 'red_card', verify: true, simple: true },
  { key: 'sub', label: 'Substitution', group: 'Discipline', tone: 'info', kind: 'official', type: 'substitution', verify: true, pair: true, simple: true },
];
// Laws of the Game (Law 12) caution and sending-off reasons, shown when a card is confirmed.
export const CARD_REASONS = {
  yellow_card: ['Unsporting behaviour', 'Dissent', 'Persistent offences', 'Delaying the restart', 'Not respecting the distance', 'Entering or leaving without permission', 'Reckless tackle', 'Stopping a promising attack', 'Excessive celebration'],
  red_card: ['Second caution', 'Serious foul play', 'Violent conduct', 'Denying an obvious goal-scoring opportunity', 'Deliberate handball to stop a goal', 'Spitting or biting', 'Offensive or abusive language'],
};
export const GROUPS = ['Possession', 'Attack', 'Defence', 'Goalkeeping', 'Discipline'];
/** Desk buttons for a mode. Competitions without goalkeepers get no Goalkeeping buttons (no "Save"). */
export const eventsFor = (mode, { noKeeper = false } = {}) =>
  EVENTS.filter((e) => (mode === 'advanced' || e.simple) && !(noKeeper && e.group === 'Goalkeeping'));

// 18 optional pitch zones: 6 columns (own goal to opponent goal, home attacking left to right) x 3 rows.
export const ZONES = Array.from({ length: 18 }, (_, i) => ({ id: i + 1, x: ((i % 6) + 0.5) * (100 / 6), y: (Math.floor(i / 6) + 0.5) * (100 / 3) }));

/** Possession seconds per team from spells; an open spell runs to the current clock. */
export function possessionTotals(spells = [], clockSeconds = 0, homeId, awayId) {
  const totals = { [homeId]: 0, [awayId]: 0 };
  for (const s of spells) {
    const end = s.end == null ? Math.max(clockSeconds, s.start) : s.end;
    if (s.team_id in totals) totals[s.team_id] += Math.max(0, end - s.start);
  }
  const all = totals[homeId] + totals[awayId];
  const home = all ? Math.round((totals[homeId] / all) * 100) : 50;
  return { home, away: all ? 100 - home : 50, seconds: totals, total: all };
}
export const openPossessionTeam = (spells = []) => spells.find((s) => s.end == null)?.team_id || null;

const call = async (name, params) => { const { data, error } = await supabase.rpc(name, params); if (error) throw error; return data; };
const uuid = () => globalThis.crypto.randomUUID();

export const getPossession = (matchId) => call('skor_match_possession', { p_match_id: matchId });
/** Public possession percentages (total and per half) for the match page. */
export const getPublicPossession = (matchId) => call('skor_match_possession_public', { p_match_id: matchId });
export const setPossession = (matchId, teamId, clockSeconds) => call('skor_set_match_possession', { p_match_id: matchId, p_team_id: teamId || null, p_clock_seconds: Math.max(0, Math.floor(clockSeconds || 0)) });

/** Records one capture. Returns { kind, id, label } for the undo stack. */
export async function recordCapture({ match, event, team, player, second: other, clock, zone, reason = null, extraMeta = null }) {
  const minute = Math.floor(clock / 60), sec = clock % 60;
  const pid = player ? player.tournament_player_id || player.player_id || player.id : null;
  if (event.kind === 'analysis') {
    const row = await call('phase6_record_analysis_event', {
      p_match_id: match.id, p_team_id: team, p_player_id: pid, p_event_code: event.code, p_outcome: event.outcome || null,
      p_minute: minute, p_second: sec, p_period: minute < (Number(match.period_duration_minutes) || 45) ? 'FIRST_HALF' : (match.match_period || null),
      p_x: zone ? Number(zone.x.toFixed(2)) : null, p_y: zone ? Number(zone.y.toFixed(2)) : null,
      p_idempotency_key: uuid(), p_metadata: { client: 'SKOR_MATCH_DESK', zone: zone?.id || null }, p_source: 'ANALYST_LIVE',
    });
    return { kind: 'analysis', id: row?.id, label: event.label };
  }
  const onId = event.pair ? pid : null, offId = event.pair ? (other?.tournament_player_id || other?.player_id || other?.id) : null;
  const payload = {
    match_id: match.id, team_id: team, tournament_player_id: event.team ? null : pid, player_name: player?.display_name || null,
    related_tournament_player_id: offId, related_player_name: other?.display_name || null,
    event_type: event.type, minute, event_second: sec, mutation_id: uuid(),
    metadata: { client_source: 'SKOR_MATCH_DESK', zone: zone?.id || null, ...(event.meta || {}), ...(extraMeta || {}), ...(reason ? { reason, card_reason: reason } : {}), ...(event.pair ? { player_on_id: onId, player_off_id: offId, substitution_window_id: `desk-${team}-${minute}` } : {}) },
  };
  return sendOfficial(payload, event.label);
}

/** Sends an official event; on a dropped connection it is kept on this device and synced later. */
async function sendOfficial(payload, label) {
  try {
    const result = await call('core_record_match_event_v1', outboxParams(payload));
    return { kind: 'official', id: result?.event?.id, label };
  } catch (error) {
    if (!shouldQueue(error)) throw error;
    queueEvent(payload);
    return { kind: 'queued', id: null, mutationId: payload.mutation_id, label };
  }
}
const outboxParams = (p) => ({ ...outboxRpcParams(p), p_metadata: p.metadata });

/** Sends Match Desk events saved on this device while the connection was down. */
export const flushDeskOutbox = () => flushOutbox(async (p) => { await call('core_record_match_event_v1', outboxRpcParams(p)); });

/** Goal types that can carry an assist (penalties and own goals can't). */
export const ASSIST_TYPES = ['goal'];
/** Open-play goals get the "Assisted by" step; penalties, own goals and direct free kicks don't. */
export const takesAssist = (event) => event?.type === 'goal' && !event?.meta?.goal_type;
/** Sets, clears or skips the assist on a saved goal (one assist event per goal; the goal mirrors it). */
export async function setGoalAssist(goalEventId, status, assister = null, reason = null) {
  const id = assister ? assister.tournament_player_id || assister.player_id || assister.id : null;
  return call('skor_set_goal_assist', { p_goal_event_id: goalEventId, p_status: status, p_assist_player_id: id, p_reason: reason });
}
/** Saves the assist for a goal: the assister is the player, the scorer the related player (same as the organiser match centre). */
export async function recordAssist({ match, team, assister, scorer, clock, goalEventId = null }) {
  const id = (p) => p?.tournament_player_id || p?.player_id || p?.id || null;
  return sendOfficial({
    match_id: match.id, team_id: team, tournament_player_id: id(assister), player_name: assister?.display_name || null,
    related_tournament_player_id: id(scorer), related_player_name: scorer?.display_name || null,
    event_type: 'assist', minute: Math.floor(clock / 60), event_second: clock % 60, mutation_id: uuid(),
    metadata: { client_source: 'SKOR_MATCH_DESK', goal_event_id: goalEventId },
  }, 'Assist');
}

export async function undoCapture(entry) {
  if (entry?.kind === 'queued') { if (dropQueued(entry.mutationId)) return null; throw new Error('This event has already synced. Refresh the log, then undo it there.'); }
  if (!entry?.id) throw new Error('Nothing to undo.');
  if (entry.kind === 'analysis') return call('phase6_delete_analysis_event', { p_event_id: entry.id, p_reason: 'Undo from SKOR Match Desk' });
  return call('operator_undo_match_event', { p_event_id: entry.id, p_session_id: null });
}

/** Players for both teams: approved lineup participation when available, otherwise the registered squad. */
export async function loadSquads(match) {
  const part = await call('phase6_get_active_players', { p_match_id: match.id }).catch(() => null);
  const rows = part?.players || [];
  if (rows.length) {
    // Positions come from the registered squad (participation rows do not carry them).
    const ids = [...new Set(rows.map((p) => p.tournament_player_id).filter(Boolean))];
    const pos = new Map();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase.from('tournament_players').select('id,position').in('id', ids.slice(i, i + 200));
      for (const r of data || []) pos.set(r.id, r.position);
    }
    return { source: 'lineup', players: rows.map((p) => ({ ...p, position: p.position || pos.get(p.tournament_player_id) || null, onPitch: String(p.state || '').toUpperCase() === 'ACTIVE' || (p.started && !p.exited_minute && !p.sent_off_minute) })) };
  }
  // Before kickoff (or if lineups were never locked): use the latest submitted lineup per team.
  const { data: subs } = await supabase.from('match_lineup_submissions').select('id,team_id,status,submitted_at')
    .eq('match_id', match.id).in('status', ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'LOCKED', 'MATCH_STARTED', 'FINALIZED']);
  const latest = new Map();
  for (const s of subs || []) { const cur = latest.get(s.team_id); if (!cur || String(s.submitted_at || '') > String(cur.submitted_at || '')) latest.set(s.team_id, s); }
  if (latest.size) {
    const ids = [...latest.values()].map((s) => String(s.id));
    const base = 'id,lineup_id,team_id,tournament_player_id,display_name,jersey_number,position,is_starting,is_goalkeeper,is_captain';
    // registered_jersey_number exists once the match-day shirt numbers SQL is applied; fall back without it.
    let { data: lp, error: lpError } = await supabase.from('match_lineup_players').select(`${base},registered_jersey_number`).in('lineup_id', ids);
    if (lpError) ({ data: lp } = await supabase.from('match_lineup_players').select(base).in('lineup_id', ids));
    if (lp?.length) {
      const statuses = [...latest.values()].map((s) => String(s.status).toUpperCase());
      return {
        source: 'submitted', statuses: Object.fromEntries([...latest.values()].map((s) => [s.team_id, String(s.status).toUpperCase()])),
        approved: statuses.every((s) => s !== 'SUBMITTED' && s !== 'UNDER_REVIEW'),
        players: lp.map((p) => ({ ...p, jersey_number: p.jersey_number == null ? null : Number(p.jersey_number), registered_jersey_number: p.registered_jersey_number == null ? null : Number(p.registered_jersey_number), onPitch: !!p.is_starting })),
      };
    }
  }
  const { data, error } = await supabase.from('tournament_players').select('id,display_name,jersey_number,position,team_id,status')
    .in('team_id', [match.home_team_id, match.away_team_id].filter(Boolean)).eq('tournament_id', match.tournament_id).order('jersey_number', { nullsFirst: false }).limit(200);
  if (error) throw error;
  return { source: 'squad', players: (data || []).filter((p) => !['released', 'withdrawn', 'transferred'].includes(String(p.status || '').toLowerCase())).map((p) => ({ ...p, tournament_player_id: p.id, onPitch: true })) };
}

export const getPendingLineups = (tournamentId) => call('skor_pending_lineups', { p_tournament_id: tournamentId });
export const approveAndLockLineup = (submissionId) => call('review_lineup', { p_submission_id: submissionId, p_action: 'APPROVE_AND_LOCK', p_note: null });

export const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// ---- Pitch layout for the pop-up: goalkeeper, defenders, midfielders, forwards ----
function lineOf(p) {
  const v = String(p.position || '').toLowerCase();
  if (p.is_goalkeeper || /goal|keeper|^gk$/.test(v)) return 'GK';
  if (/def|back|^cb|^lb|^rb|wb|sweeper|centre-?half/.test(v)) return 'DEF';
  if (/mid|^cm|^dm|^am|cdm|cam|^lm|^rm/.test(v)) return 'MID';
  if (/forw|strik|^st$|^cf|wing|attack|^lw|^rw|^ss$/.test(v)) return 'FWD';
  return null;
}
/** Lines from own goal to attack. Players without a position fill a 4-4-2 shape by shirt number. */
export function pitchLines(players = []) {
  const lines = { GK: [], DEF: [], MID: [], FWD: [] }, rest = [];
  for (const p of [...players].sort((a, b) => Number(a.jersey_number ?? 99) - Number(b.jersey_number ?? 99))) {
    const l = lineOf(p); if (l) lines[l].push(p); else rest.push(p);
  }
  if (!lines.GK.length && rest.length) lines.GK.push(rest.shift());
  for (const [line, target] of [['DEF', 4], ['MID', 4]]) while (rest.length && lines[line].length < target) lines[line].push(rest.shift());
  lines.FWD.push(...rest);
  return ['GK', 'DEF', 'MID', 'FWD'].map((k) => ({ key: k, players: lines[k] })).filter((l) => l.players.length);
}

// ---- Match stats (official events + analysis events) ----
async function allRows(build) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}
export async function loadMatchStats(match) {
  const [official, analysis] = await Promise.all([
    allRows(() => supabase.from('match_events').select('id,event_type,team_id,minute,event_second,player_name,related_player_name,status').eq('match_id', match.id).order('minute').order('id')),
    allRows(() => supabase.from('match_analysis_events').select('id,event_type,outcome,team_id').eq('match_id', match.id).is('deleted_at', null).order('id')).catch(() => []),
  ]);
  const counted = (rows, test) => (team) => rows.filter((r) => r.team_id === team && test(r)).length;
  const off = (types) => counted(official, (r) => types.includes(String(r.event_type).toLowerCase()));
  const ana = (code, outcomes) => counted(analysis, (r) => r.event_type === code && (!outcomes || outcomes.includes(r.outcome)));
  const h = match.home_team_id, a = match.away_team_id;
  const row = (label, fn, opts = {}) => ({ label, home: fn(h), away: fn(a), ...opts });
  const passesOk = ana('PASS', ['COMPLETED']), passesAll = ana('PASS');
  const acc = (team) => { const all = passesAll(team); return all ? Math.round((passesOk(team) / all) * 100) : 0; };
  const rows = [
    row('Goals', () => 0, { value: true, home: match.home_score ?? 0, away: match.away_score ?? 0 }),
    row('Shots on target', off(['shot_on_target', 'goal', 'penalty_goal'])),
    row('Shots off target', off(['shot_off_target'])),
    row('Shots blocked', off(['shot_blocked'])),
    row('Big chances created', off(['big_chance_created'])),
    row('Big chances missed', off(['big_chance_missed'])),
    row('Penalties won', off(['penalty_won'])),
    row('Hit the woodwork', off(['hit_woodwork'])),
    row('Corners', off(['corner'])),
    row('Fouls', off(['foul'])),
    row('Offsides', off(['offside'])),
    row('Yellow cards', off(['yellow_card'])),
    row('Red cards', off(['red_card', 'second_yellow_red'])),
    row('Goalkeeper saves', off(['goalkeeper_save', 'penalty_saved'])),
    row('Penalties saved', off(['penalty_saved'])),
    row('Errors leading to a shot or goal', off(['error_lead_to_shot', 'error_lead_to_goal'])),
    row('Passes completed', passesOk),
    row('Pass accuracy %', acc, { suffix: '%' }),
    row('Tackles won', ana('TACKLE', ['WON'])),
    row('Interceptions', ana('INTERCEPTION')),
    row('Recoveries', ana('RECOVERY')),
    row('Duels won', (t) => ana('GROUND_DUEL', ['WON'])(t) + ana('AERIAL_DUEL', ['WON'])(t)),
  ];
  return { rows, official, analysisCount: analysis.length };
}

// ---- Match length (grassroots matches are often 20-40 minute halves) ----
export const halfLength = (match) => Number(match?.period_duration_minutes) > 0 ? Number(match.period_duration_minutes) : 45;
