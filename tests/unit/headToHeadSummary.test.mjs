import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeHeadToHead} from '../../src/lib/headToHeadSummary.js';
const rows=[
 {match_id:'one',competition_id:'cup',season_id:'old',a_score:2,b_score:1},
 {match_id:'two',competition_id:'league',season_id:'new',a_score:0,b_score:0,a_pens:5,b_pens:4},
 {match_id:'three',competition_id:'cup',season_id:'new',a_score:3,b_score:0,walkover:true},
];
test('default history combines all competitions and seasons and counts each match once',()=>{
 const result=summarizeHeadToHead([...rows,rows[0]]);
 assert.equal(result.meetings,3);assert.equal(result.aWins,2);assert.equal(result.draws,1);
 assert.equal(result.aGoals,2);assert.equal(result.bGoals,1);assert.equal(result.walkovers,1);assert.equal(result.aAwarded,3);assert.equal(result.aShootouts,1);
});
test('competition and season filters are explicit and reversible',()=>{
 assert.equal(summarizeHeadToHead(rows,{competitionId:'cup'}).meetings,2);
 assert.equal(summarizeHeadToHead(rows,{seasonId:'new'}).meetings,2);
 assert.equal(summarizeHeadToHead(rows,{competitionId:'cup',seasonId:'new'}).meetings,1);
 assert.equal(summarizeHeadToHead(rows,{competitionId:'unknown'}).meetings,0);
 assert.equal(summarizeHeadToHead(rows,{}).meetings,3);
});
