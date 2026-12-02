// Every event writer must refresh the canonical feed as well as legacy readers.
export function invalidateMatchEventQueries(client, matchId) {
  return Promise.all([
    'match-events', 'events', 'phase5-events', 'match', 'phase5-match',
    'match-lineup-players', 'phase5-locked-lineup',
  ].map(key => client.invalidateQueries({ queryKey: [key, matchId] })));
}

export function validateSubstitutionSelection({ playerId, relatedPlayerId, teamId, lineupPlayers }) {
  if (!playerId || !relatedPlayerId) throw new Error('Select the incoming and outgoing players.');
  if (playerId === relatedPlayerId) throw new Error('Incoming and outgoing players must be different.');
  const hasPlayer = id => lineupPlayers.some(player => player.team_id === teamId &&
    [player.tournament_player_id, player.player_id, player.id, player.operator_player_id].filter(Boolean).includes(id));
  if (!hasPlayer(playerId) || !hasPlayer(relatedPlayerId)) {
    throw new Error('Add both players to this match lineup in Match setup before recording the substitution.');
  }
}
