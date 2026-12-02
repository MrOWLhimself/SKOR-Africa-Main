import test from 'node:test';
import assert from 'node:assert/strict';
import {publicSeasonPath,publicTournamentPath} from '../../src/lib/publicEntityRoutes.js';
test('current and archived editions open their own tournament',()=>{
 const competition={seasons:[{id:'current',tournament_id:'cup-2026'},{id:'past',tournament_id:'cup-2025'}]};
 assert.equal(publicSeasonPath({id:'current'},competition),'/tournament?id=cup-2026');
 assert.equal(publicSeasonPath({season_id:'past'},competition),'/tournament?id=cup-2025');
 assert.equal(publicSeasonPath({id:'history-row',tournament_id:'cup-2024'},competition),'/tournament?id=cup-2024');
});
test('unlinked history cannot silently open the current edition or its own history row',()=>{
 assert.equal(publicSeasonPath({id:'history-row'},{slug:'cup',current_tournament_id:'current'}),null);
 assert.equal(publicSeasonPath({},{}),null);
});
test('canonical tournament slug and identifier routes are encoded',()=>{
 assert.equal(publicTournamentPath({slug:'cup 2026'}),'/tournament/cup%202026');
 assert.equal(publicTournamentPath({id:'a&b'}),'/tournament?id=a%26b');
});
