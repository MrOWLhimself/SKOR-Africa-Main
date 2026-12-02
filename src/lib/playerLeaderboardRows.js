const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;

export function leaderboardIdentity(player, index = 0) {
  const id = player.tournament_player_id || player.id || player.profile_id || player.player_id;
  return JSON.stringify([player.tournament_id || '', player.season_id || '', player.team_id || '', id || `unlinked:${index}`]);
}

// These rows already contain totals. Repeated snapshots must never be added.
export function uniquePlayerLeaderboardRows(players = []) {
  const rows = new Map();
  const priority = player => player.statistics_source === 'official_season_snapshot' ? 2 : player.statistics_source === 'match_center' ? 1 : 0;
  players.forEach((player, index) => {
    const key = leaderboardIdentity(player, index);
    const prior = rows.get(key);
    if (!prior || priority(player) > priority(prior) || (priority(player) === priority(prior) && String(player.checked_at || '') >= String(prior.checked_at || ''))) rows.set(key, player);
  });
  return [...rows.values()];
}

export function playerLeaderboardValue(player, tab) {
  if (tab === 'cards') return number(player.yellow_cards) + number(player.red_cards);
  if (tab === 'penalties') return number(player.penalties_scored);
  if (tab === 'rating') return number(player.avg_rating);
  return number(player[tab]);
}

export function playerLeaderboardRows(players, tab) {
  return uniquePlayerLeaderboardRows(players)
    .filter(player => tab === 'penalties'
      ? number(player.penalties_scored) + number(player.penalties_missed) > 0
      : playerLeaderboardValue(player, tab) > 0)
    .sort((a, b) => playerLeaderboardValue(b, tab) - playerLeaderboardValue(a, tab) || String(a.display_name || '').localeCompare(String(b.display_name || '')))
    .slice(0, 25);
}
