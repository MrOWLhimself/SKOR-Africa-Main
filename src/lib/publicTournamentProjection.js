import { uniquePlayerLeaderboardRows } from './playerLeaderboardRows.js';
import { publicStageProjection, sameStage, knockoutMatch, earlyBracketEnabled } from './stageVisibility.js';
const completed = match => ['completed', 'finished', 'ended', 'full_time', 'full time', 'ft'].includes(String(match.status || '').toLowerCase());
const nameKey = value => String(value || '').replace(/^\s*#?\d+\s+/, '').trim().replace(/\s+/g, ' ').toLowerCase();
const playerKey = player => `${player.team_id || ''}:${nameKey(player.display_name || player.player_name)}`;
const standingKey = row => `${row.tournament_id || ''}:${row.season_id || ''}:${row.stage_id || ''}:${row.group_name || ''}:${row.team_id || ''}`;


export function mergePlayerSeasonStatistics(matchStatistics = [], seasonStatistics = [], registrations = []) {
  const aliases = new Map();
  const names = new Map();
  for (const player of registrations) {
    if (!player.profile_id) continue;
    for (const id of [player.id, player.player_id, player.profile_id]) if (id) aliases.set(`${player.team_id}:${id}`, player.profile_id);
    const key = playerKey(player);
    names.set(key, names.has(key) && names.get(key) !== player.profile_id ? null : player.profile_id);
  }
  const covered = new Set(seasonStatistics.map(row => `${row.team_id}:${row.profile_id}`));
  const remaining = matchStatistics.filter(row => {
    const identity = aliases.get(`${row.team_id}:${row.player_id}`) || names.get(playerKey(row)) || row.player_id;
    return !covered.has(`${row.team_id}:${identity}`);
  });
  return [...remaining, ...seasonStatistics.map(row => ({ ...row, player_id: row.profile_id, player_name: row.display_name }))];
}

// The current tournament owns the public read model for both tournament and competition pages.
export function projectPublicTournament(data, matches, statistics, ratings) {
  const stages = [...(data.all_stages || [])];
  for (const match of matches) {
    if (knockoutMatch(match) && match.stage_id && !stages.some(stage => sameStage(match, stage))) {
      stages.push({id: match.stage_id, name: 'Knockout', stage_type: 'knockout', status: 'upcoming', order_index: stages.length + 1});
    }
  }
  const publicStages = publicStageProjection(stages, matches, { earlyBracket: earlyBracketEnabled(data.tournament) });
  matches = publicStages.matches;
  data = {...data, current_stage: publicStages.current || data.current_stage,
    all_stages: publicStages.stages,
    stage_history: publicStages.stages.map(stage => {
      const previous = (data.stage_history || []).find(row => sameStage({stage_id: row.stage?.id}, stage)) || {};
      return {...previous, stage, matches: matches.filter(match => sameStage(match, stage))};
    })};
  const registered = data.players || [];
  const byIdentity = new Map();
  const byName = new Map();
  for (const player of registered) {
    for (const id of [player.profile_id, player.player_id, player.id]) {
      if (id) byIdentity.set(`${player.team_id}:${id}`, player);
    }
    if (nameKey(player.display_name || player.player_name)) {
      const key = playerKey(player);
      byName.set(key, byName.has(key) ? null : player);
    }
  }

  const ratingValues = new Map();
  for (const row of ratings) {
    const rating = Number(row.final_rating ?? row.rating);
    if (!row.tournament_player_id || !Number.isFinite(rating) || rating <= 0) continue;
    const values = ratingValues.get(row.tournament_player_id) || [];
    values.push(rating);
    ratingValues.set(row.tournament_player_id, values);
  }
  const rated = player => {
    const values = ratingValues.get(player?.id) || [];
    return { avg_rating: values.length ? values.reduce((a, b) => a + b, 0) / values.length : (player?.avg_rating ?? null), rating_count: values.length || Number(player?.rating_count || 0) };
  };

  const used = new Set();
  const players = statistics.map(row => {
    const matched = byIdentity.get(`${row.team_id}:${row.player_id}`)
      || (row.player_name && row.player_name !== 'Player' ? byName.get(playerKey(row)) : null)
      || (String(row.player_id || '').startsWith('name:') ? byName.get(`${row.team_id}:${String(row.player_id).split(':').slice(2).join(':')}`) : null);
    if (matched) used.add(matched.id);
    const identity = matched?.profile_id || (String(row.player_id || '').startsWith('name:') ? null : row.player_id);
    return {
      ...matched, ...row,
      id: matched?.id || row.player_id,
      profile_id: identity,
      display_name: row.player_name && row.player_name !== 'Player' ? row.player_name : (matched?.display_name || matched?.player_name || row.player_name),
      ...rated(matched),
    };
  });
  for (const player of registered) {
    if (!used.has(player.id)) players.push({ ...player, ...rated(player) });
  }

  // Stored standings preserve custom competition points, adjustments and zero-match teams.
  const allStandings = [...new Map([...(data.standings || [])]
    .sort((a, b) => String(a.updated_at || '').localeCompare(String(b.updated_at || '')))
    .map(row => [standingKey(row), row])).values()];
  const currentStageId = data.current_stage?.id;
  const stageStandings = currentStageId ? allStandings.filter(row => row.stage_id === currentStageId) : [];
  const standings = stageStandings.length ? stageStandings : allStandings.filter(row => !row.stage_id);

  return { ...data, matches, all_standings: allStandings, fixtures: matches.filter(m => !completed(m)),
    results: matches.filter(completed), players: uniquePlayerLeaderboardRows(players), standings,
    top_scorers: uniquePlayerLeaderboardRows(players).filter(p => Number(p.goals) > 0).sort((a, b) => Number(b.goals) - Number(a.goals)).slice(0, 25) };
}

