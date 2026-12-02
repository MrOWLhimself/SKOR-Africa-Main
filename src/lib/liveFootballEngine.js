export const asNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export const normalizeTeamStanding = (row = {}) => {
  const gf = asNumber(row.goals_for ?? row.gf);
  const ga = asNumber(row.goals_against ?? row.ga);
  const gd = row.goal_difference ?? row.gd ?? (gf - ga);
  return {
    ...row,
    played: asNumber(row.played ?? row.matches_played),
    won: asNumber(row.won ?? row.wins),
    drawn: asNumber(row.drawn ?? row.draws),
    lost: asNumber(row.lost ?? row.losses),
    goals_for: gf,
    goals_against: ga,
    goal_difference: asNumber(gd),
    points: asNumber(row.points),
  };
};

export const buildTeamRankings = (standings = []) => {
  return standings
    .map(normalizeTeamStanding)
    .sort((a, b) =>
      asNumber(b.points) - asNumber(a.points) ||
      asNumber(b.goal_difference) - asNumber(a.goal_difference) ||
      asNumber(b.goals_for) - asNumber(a.goals_for) ||
      String(a.team_name || a.name || '').localeCompare(String(b.team_name || b.name || ''))
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));
};

const eventKind = (event = {}) => String(event.event_type || event.type || event.kind || '').toLowerCase();
const getEventPlayerId = (event = {}) => event.player_id || event.scorer_id || event.assist_player_id || event.player || event.profile_id || null;
const getEventPlayerName = (event = {}) => event.player_name || event.scorer_name || event.assist_player_name || event.player || 'Unknown Player';

export const aggregatePlayerStatsFromEvents = (matchEvents = []) => {
  const map = new Map();
  const ensure = (event) => {
    const id = getEventPlayerId(event) || getEventPlayerName(event);
    if (!map.has(id)) {
      map.set(id, {
        id,
        player_id: getEventPlayerId(event),
        profile_id: event.profile_id,
        full_name: getEventPlayerName(event),
        player_name: getEventPlayerName(event),
        team_id: event.team_id,
        team_name: event.team_name,
        competition_id: event.competition_id,
        season_id: event.season_id,
        tournament_id: event.tournament_id,
        goals: 0,
        assists: 0,
        yellow_cards: 0,
        red_cards: 0,
        mvp_awards: 0,
        appearances: 0,
        passes_completed: 0,
        passes_failed: 0,
        key_passes: 0,
        shots_on_target: 0,
        shots_off_target: 0,
        tackles_won: 0,
        interceptions: 0,
        clearances: 0,
        goalkeeper_saves: 0,
        live_engine_source: true,
      });
    }
    return map.get(id);
  };

  for (const event of matchEvents) {
    if (event.status && !['approved','confirmed','verified','published'].includes(String(event.status).toLowerCase())) continue;
    const kind = eventKind(event);
    const player = ensure(event);
    if (['goal','penalty_goal'].includes(kind)) player.goals += 1;
    if (kind.includes('assist')) player.assists += 1;
    if (kind.includes('yellow')) player.yellow_cards += 1;
    if (kind.includes('red')) player.red_cards += 1;
    if (kind.includes('mvp') || kind.includes('player_of_the_match')) player.mvp_awards += 1;
    if (kind === 'pass_completed') player.passes_completed += 1;
    if (kind === 'pass_failed') player.passes_failed += 1;
    if (kind === 'key_pass') player.key_passes += 1;
    if (kind === 'shot_on_target') player.shots_on_target += 1;
    if (kind === 'shot_off_target') player.shots_off_target += 1;
    if (kind === 'tackle_won') player.tackles_won += 1;
    if (kind === 'interception') player.interceptions += 1;
    if (kind === 'clearance') player.clearances += 1;
    if (kind === 'goalkeeper_save') player.goalkeeper_saves += 1;
  }

  return [...map.values()];
};

export const mergePlayerStatRecords = (records = [], eventStats = []) => {
  const map = new Map();
  const keyOf = (row) => row.player_id || row.profile_id || row.id || row.player_name || row.full_name || 'unknown';
  for (const row of [...records, ...eventStats]) {
    const key = keyOf(row);
    const current = map.get(key) || {};
    map.set(key, {
      ...current,
      ...row,
      goals: asNumber(current.goals) + asNumber(row.goals),
      assists: asNumber(current.assists) + asNumber(row.assists),
      appearances: Math.max(asNumber(current.appearances), asNumber(row.appearances)),
      yellow_cards: asNumber(current.yellow_cards) + asNumber(row.yellow_cards),
      red_cards: asNumber(current.red_cards) + asNumber(row.red_cards),
      mvp_awards: asNumber(current.mvp_awards) + asNumber(row.mvp_awards),
    });
  }
  return [...map.values()];
};

export const buildHallOfFameCandidates = ({ playerStats = [], standings = [], matches = [] } = {}) => {
  const players = [...playerStats].sort((a, b) =>
    asNumber(b.goals) - asNumber(a.goals) ||
    asNumber(b.assists) - asNumber(a.assists) ||
    asNumber(b.mvp_awards) - asNumber(a.mvp_awards)
  );
  const teams = buildTeamRankings(standings);
  const completedMatches = matches.filter(m => String(m.status || '').toLowerCase().includes('complete')).length;
  return {
    topScorer: players[0] || null,
    topAssist: [...playerStats].sort((a,b)=>asNumber(b.assists)-asNumber(a.assists))[0] || null,
    mvp: [...playerStats].sort((a,b)=>asNumber(b.mvp_awards)-asNumber(a.mvp_awards))[0] || null,
    leadingTeam: teams[0] || null,
    completedMatches,
  };
};
