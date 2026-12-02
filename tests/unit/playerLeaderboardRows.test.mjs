import test from 'node:test';
import assert from 'node:assert/strict';
import { uniquePlayerLeaderboardRows, playerLeaderboardRows, playerLeaderboardValue } from '../../src/lib/playerLeaderboardRows.js';

test('duplicate total snapshots appear once and are never summed', () => {
  const row={id:'joshua',team_id:'childhood',display_name:'Joshua',assists:1,yellow_cards:1};
  assert.equal(uniquePlayerLeaderboardRows([row,{...row},{...row}]).length,1);
  assert.equal(playerLeaderboardRows([row,{...row}],'assists')[0].assists,1);
  assert.equal(uniquePlayerLeaderboardRows([row,{...row,id:'other',team_id:'other-team'}]).length,2);
});
test('each tab filters and formats its own numeric metric', () => {
  const rows=[{id:'a',assists:2,yellow_cards:'1',red_cards:'1'}, {id:'b',penalties_scored:0,penalties_missed:1}, {id:'c',goals:0}];
  assert.equal(playerLeaderboardValue(rows[0],'cards'),2);
  assert.deepEqual(playerLeaderboardRows(rows,'assists').map(p=>p.id),['a']);
  assert.deepEqual(playerLeaderboardRows(rows,'cards').map(p=>p.id),['a']);
  assert.deepEqual(playerLeaderboardRows(rows,'penalties').map(p=>p.id),['b']);
  assert.equal(playerLeaderboardRows(rows,'goals').length,0);
});
