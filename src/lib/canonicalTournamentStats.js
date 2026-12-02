import {footballGoalSummary} from './footballResults';
const norm = (value = '') => String(value || '')
  .replace(/^\s*#?\d+\s+/, '')
  .trim()
  .replace(/\s+/g, ' ')
  .toLowerCase();

const statFromEvents = (events = []) => {
  let goals = 0, assists = 0, yellow_cards = 0, red_cards = 0, penalties_scored = 0, own_goals = 0;
  for (const e of events) {
    const type = String(e?.event_type || '').toLowerCase();
    if (type === 'goal') goals += 1;
    else if (type === 'penalty_goal') { goals += 1; penalties_scored += 1; }
    else if (type === 'assist') assists += 1;
    else if (type === 'yellow_card' || type === 'yellow') yellow_cards += 1;
    else if (type === 'red_card' || type === 'red') red_cards += 1;
    else if (type === 'own_goal') own_goals += 1;
  }
  return { goals, assists, yellow_cards, red_cards, penalties_scored, own_goals };
};

const eventKey = (e, index) => String(e?.id || e?.source_event_id || `${e?.match_id || ''}:${e?.minute || ''}:${e?.event_type || ''}:${e?.player_name || ''}:${index}`);

/**
 * One public player-stat resolver for every tournament surface.
 * Stored TournamentPlayer values are preserved for imported/historical competitions,
 * while canonical MatchEvent values supplement them for live/event-backed competitions.
 * Events are resolved by profile_id first, then exact normalized player name + team,
 * so newly imported events without profile linkage still land on the correct player.
 */
export function mergeTournamentPlayerStats(players = [], events = []) {
  const byProfile = new Map();
  const byNameTeam = new Map();

  events.forEach((e, index) => {
    if (!e?.player_name && !e?.profile_id) return;
    const wrapped = { ...e, __eventKey: eventKey(e, index) };
    if (e.profile_id) {
      const key = String(e.profile_id);
      if (!byProfile.has(key)) byProfile.set(key, []);
      byProfile.get(key).push(wrapped);
    }
    const name = norm(e.player_name);
    if (name) {
      const key = `${name}::${String(e.team_id || '')}`;
      if (!byNameTeam.has(key)) byNameTeam.set(key, []);
      byNameTeam.get(key).push(wrapped);
      if (!e.team_id) {
        const loose = `${name}::`;
        if (!byNameTeam.has(loose)) byNameTeam.set(loose, []);
        byNameTeam.get(loose).push(wrapped);
      }
    }
  });

  const claimedEventKeys = new Set();
  const merged = players.map((p) => {
    const found = new Map();
    if (p?.profile_id && byProfile.has(String(p.profile_id))) {
      byProfile.get(String(p.profile_id)).forEach(e => found.set(e.__eventKey, e));
    }
    const name = norm(p?.display_name || p?.player_name || p?.name);
    if (name) {
      const exactTeamKey = `${name}::${String(p?.team_id || '')}`;
      (byNameTeam.get(exactTeamKey) || []).forEach(e => found.set(e.__eventKey, e));
      (byNameTeam.get(`${name}::`) || []).forEach(e => found.set(e.__eventKey, e));
    }
    found.forEach((_, key) => claimedEventKeys.add(key));
    const ev = statFromEvents([...found.values()]);
    return {
      ...p,
      goals: Math.max(Number(p?.goals || 0), ev.goals),
      assists: Math.max(Number(p?.assists || 0), ev.assists),
      yellow_cards: Math.max(Number(p?.yellow_cards || 0), ev.yellow_cards),
      red_cards: Math.max(Number(p?.red_cards || 0), ev.red_cards),
      penalties_scored: Math.max(Number(p?.penalties_scored || 0), ev.penalties_scored),
      own_goals: Math.max(Number(p?.own_goals || 0), ev.own_goals),
      _event_stats: ev,
    };
  });

  // Preserve event-only players so a missing TournamentPlayer registration never hides a scorer.
  const unclaimedGroups = new Map();
  events.forEach((e, index) => {
    const key = eventKey(e, index);
    if (claimedEventKeys.has(key) || !norm(e?.player_name)) return;
    const groupKey = `${norm(e.player_name)}::${String(e.team_id || '')}`;
    if (!unclaimedGroups.has(groupKey)) unclaimedGroups.set(groupKey, []);
    unclaimedGroups.get(groupKey).push({ ...e, __eventKey: key });
  });

  const eventOnly = [...unclaimedGroups.entries()].map(([key, group]) => {
    const first = group[0] || {};
    const ev = statFromEvents(group);
    return {
      id: `event-only:${key}`,
      tournament_id: first.tournament_id,
      team_id: first.team_id || null,
      profile_id: first.profile_id || null,
      display_name: first.player_name || 'Unknown player',
      goals: ev.goals,
      assists: ev.assists,
      yellow_cards: ev.yellow_cards,
      red_cards: ev.red_cards,
      penalties_scored: ev.penalties_scored,
      own_goals: ev.own_goals,
      _event_only: true,
      _event_stats: ev,
    };
  }).filter(p => p.goals || p.assists || p.yellow_cards || p.red_cards || p.penalties_scored || p.own_goals);

  return [...merged, ...eventOnly];
}

export function getTournamentTopScorer(players = []) {
  return [...players]
    .filter(p => Number(p?.goals || 0) > 0)
    .sort((a, b) => Number(b?.goals || 0) - Number(a?.goals || 0) || String(a?.display_name || '').localeCompare(String(b?.display_name || '')))[0] || null;
}

export function completedScoreGoals(matches = []) {
  return footballGoalSummary(matches).playedGoals;
}
