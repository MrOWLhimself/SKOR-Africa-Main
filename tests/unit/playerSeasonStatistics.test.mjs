import test from 'node:test';
import assert from 'node:assert/strict';
import {calculatePlayerMatchStats} from '../../src/lib/calculatePlayerMatchStats.js';
test('official season totals replace covered ledger totals and retain other tournaments',()=>{
 const rows=[{profile_id:'p',tournament_id:'cup',match_id:'m',appearance_confirmed:true,goals:2,assists:1},{profile_id:'p',tournament_id:'other',match_id:'n',appearance_confirmed:true,goals:1}];
 rows.seasonStatistics=[{profile_id:'p',tournament_id:'cup',statistics_source:'official_season_snapshot',appearances:5,goals:7,assists:2,yellow_cards:1,red_cards:0}];
 assert.equal(calculatePlayerMatchStats(rows).goals,8);
 assert.equal(calculatePlayerMatchStats(rows).appearances,6);
 assert.equal(calculatePlayerMatchStats(rows,'cup').goals,7);
 assert.equal(calculatePlayerMatchStats(rows,'other').goals,1);
});
