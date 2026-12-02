import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import { invalidateMatchEventQueries, validateSubstitutionSelection } from '../../src/lib/matchEventCache.js';

test('saving a substitution refreshes the canonical timeline, legacy readers and lineup state', async () => {
  const client = new QueryClient();
  for (const key of ['match-events','events','phase5-events','match-lineup-players']) {
    client.setQueryData([key,'match-a'], [{id:'old'}]);
    client.setQueryData([key,'match-b'], [{id:'other'}]);
  }
  await invalidateMatchEventQueries(client, 'match-a');
  for (const key of ['match-events','events','phase5-events','match-lineup-players']) {
    assert.equal(client.getQueryState([key,'match-a']).isInvalidated,true);
    assert.equal(client.getQueryState([key,'match-b']).isInvalidated,false);
  }
  client.clear();
});

test('substitutions need two distinct players from this match team', () => {
  const selection={playerId:'bench',relatedPlayerId:'starter',teamId:'physics',lineupPlayers:[
    {tournament_player_id:'bench',team_id:'physics'},
    {tournament_player_id:'starter',team_id:'physics'},
    {tournament_player_id:'opponent',team_id:'childhood'},
  ]};
  assert.doesNotThrow(()=>validateSubstitutionSelection(selection));
  assert.throws(()=>validateSubstitutionSelection({...selection,relatedPlayerId:''}),/incoming and outgoing/);
  assert.throws(()=>validateSubstitutionSelection({...selection,relatedPlayerId:'bench'}),/different/);
  assert.throws(()=>validateSubstitutionSelection({...selection,relatedPlayerId:'opponent'}),/Match setup/);
  assert.throws(()=>validateSubstitutionSelection({...selection,lineupPlayers:[]}),/Match setup/);
});
