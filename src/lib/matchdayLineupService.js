import { supabase } from '@/lib/supabase';

async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
}

export const matchdayLineupService = {
  getEligiblePlayers: async ({ tournamentId, teamId }) => {
    const { data, error } = await supabase
      .from('tournament_players')
      .select('id,profile_id,sport_person_id,display_name,position,jersey_number,registration_status,status,team_id,tournament_id,photo_url')
      .eq('tournament_id', tournamentId)
      .eq('team_id', teamId)
      .order('jersey_number', { ascending: true });
    if (error) throw error;
    const allowed = new Set(['active', 'approved', 'registered', 'confirmed', 'paid']);
    const blocked = new Set(['pending', 'pending_approval', 'submitted', 'rejected', 'declined', 'suspended', 'inactive', 'released', 'transferred_out']);
    return (data || []).map(player => {
      const status = String(player.status || '').trim().toLowerCase();
      const registration = String(player.registration_status || '').trim().toLowerCase();
      const states = [status, registration].filter(Boolean);
      // Legacy competition rows predate the V68 status columns. Keep them usable unless an explicit blocked state exists.
      const explicitlyBlocked = states.some(state => blocked.has(state));
      const explicitlyAllowed = states.some(state => allowed.has(state));
      const legacyCompatible = states.length === 0;
      return {
        ...player,
        eligibility_reason: states.some(state => ['pending', 'pending_approval', 'submitted'].includes(state)) ? 'Awaiting organiser squad approval' : explicitlyBlocked ? `Unavailable: ${states.find(state => blocked.has(state)).replaceAll('_', ' ')}` : null,
        // A competition registration is sufficient; manually added players need not claim an account first.
        eligibility: player.id && !explicitlyBlocked && (explicitlyAllowed || legacyCompatible) ? 'ELIGIBLE' : 'INELIGIBLE',
      };
    });
  },
  getMatchdaySquad: ({ matchId, teamId }) => rpc('get_matchday_squad', { p_match_id: matchId, p_team_id: teamId }),
  saveMatchdaySquadDraft: ({ matchId, teamId, players, expectedRevision }) => rpc('save_matchday_squad_draft', {
    p_match_id: matchId, p_team_id: teamId, p_players: players, p_expected_revision: expectedRevision ?? null,
  }),
  // side = players on the pitch for this competition (11, or 7 / 5 for small-sided football).
  // rules: number (football players on the pitch) or { min, max, squad, keeper } from lineupRulesForSport.
  validateLineup: (players, rules = 11) => {
    const errors = [];
    const r = typeof rules === 'number' ? { min: rules, max: rules, squad: rules >= 11 ? 23 : rules === 7 ? 15 : rules === 5 ? 12 : rules * 2 + 1, keeper: true } : rules;
    const starters = players.filter(player => player.is_starting);
    const label = r.min === 11 && r.max === 11 ? 'Starting XI' : r.min === r.max ? `Starting ${r.min}` : 'Starting players';
    // Same wording and limits as the server (private.phase3_validate_players): the format's numbers, never a fixed 11.
    const squadMin = r.squad_min ?? r.min;
    if (players.length < squadMin || players.length > r.squad) errors.push(`Pick a matchday squad of ${squadMin} to ${r.squad} players. You selected ${players.length}.`);
    if (starters.length < r.min || starters.length > r.max) errors.push(r.football && r.min === r.max
      ? `Pick ${r.min} starters${r.keeper ? ' including a goalkeeper' : ''}. You have ${starters.length}.`
      : r.min === r.max ? `${label} requires ${r.min} players. You currently have ${starters.length}.` : `Choose ${r.min} to ${r.max} starting players. You currently have ${starters.length}.`);
    if (r.squad > 2 && players.filter(player => player.is_captain).length !== 1) errors.push('Select exactly one captain.');
    const keepers = starters.filter(player => player.is_goalkeeper).length;
    if (r.keeper && !keepers) errors.push('Mark one of your starters as the goalkeeper.');
    if (r.football && !r.legacy && r.keeper && keepers > 1) errors.push('Only one starter can be the goalkeeper.');
    const warnings = [];
    const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
    const shirts = players.map(player => num(player.jersey_number)).filter(v => v !== null);
    if (shirts.some(v => !Number.isInteger(v) || v < 0 || v > 99)) errors.push('Shirt numbers must be whole numbers from 0 to 99.');
    const seen = new Map();
    for (const player of players) { const n = num(player.jersey_number); if (n === null) continue; if (seen.has(n)) errors.push(`Shirt #${n} is used by both ${seen.get(n)} and ${player.display_name}.`); else seen.set(n, player.display_name); }
    // A changed number that matches another squad member's registered number confuses ID checks.
    for (const player of players) {
      const n = num(player.jersey_number), reg = num(player.registered_jersey_number);
      if (n === null || reg === n) continue;
      const other = players.find(o => o !== player && num(o.registered_jersey_number) === n);
      if (other) warnings.push(`${player.display_name} wears #${n}, which is ${other.display_name}'s registered number. Tell the referee before kickoff.`);
    }
    return { valid: errors.length === 0, errors, warnings };
  },
  submitLineup: ({ matchId, teamId, players, expectedRevision }) => rpc('submit_lineup', {
    p_match_id: matchId, p_team_id: teamId, p_players: players, p_expected_revision: expectedRevision ?? null,
  }),
  approveAndLockLineup: submissionId => rpc('review_lineup', { p_submission_id: submissionId, p_action: 'APPROVE_AND_LOCK', p_note: null }),
  approveLineup: submissionId => rpc('review_lineup', { p_submission_id: submissionId, p_action: 'APPROVE', p_note: null }),
  requestLineupChanges: (submissionId, note) => rpc('review_lineup', { p_submission_id: submissionId, p_action: 'REQUEST_CHANGES', p_note: note }),
  rejectLineup: (submissionId, note) => rpc('review_lineup', { p_submission_id: submissionId, p_action: 'REJECT', p_note: note }),
  lockLineup: submissionId => rpc('review_lineup', { p_submission_id: submissionId, p_action: 'LOCK', p_note: null }),
  // Organiser override: reopen an approved/locked/started lineup for correction (reason required, logged as REOPEN_OVERRIDE).
  reopenLineup: (submissionId, note) => rpc('review_lineup', { p_submission_id: submissionId, p_action: 'REOPEN', p_note: note }),
  getOfficialLockedLineup: matchId => rpc('get_official_locked_lineup', { p_match_id: matchId }),
  // Team officials (bench staff) for the match day: { [team_id]: [{ full_name, role }] }
  setLineupKit: ({ matchId, teamId, kit }) => rpc('skor_set_lineup_kit', { p_match: String(matchId), p_team: String(teamId), p_kit: kit }),
  setLineupShape: ({ matchId, teamId, shape }) => rpc('skor_set_lineup_shape', { p_match: String(matchId), p_team: String(teamId), p_shape: shape }),
  getLineupKits: matchId => rpc('skor_lineup_kits', { p_match: String(matchId) }),
  changeLineupNumber: ({ lineupPlayerId, number, reason }) => rpc('skor_change_lineup_number', { p_lineup_player: String(lineupPlayerId), p_number: number, p_reason: reason || null }),
  getLineupOfficials: matchId => rpc('skor_lineup_officials', { p_match: String(matchId) }),
  saveLineupOfficials: ({ matchId, teamId, officials }) => rpc('skor_set_lineup_officials', { p_match: String(matchId), p_team: String(teamId), p_officials: officials }),
};
