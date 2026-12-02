import test from 'node:test';
import assert from 'node:assert/strict';
import {scrabbleSpread,scrabbleRounds,scrabbleDefaultRound,scrabbleResultLabel} from '../../src/lib/scrabblePresentation.js';
test('unplayed scores stay unknown, completed zero scores and negative spread are valid',()=>{
 assert.equal(scrabbleSpread({status:'Scheduled',home_score:0,away_score:0}),null);
 assert.equal(scrabbleSpread({status:'Completed',home_score:0,away_score:100}),-100);
 assert.equal(scrabbleSpread({status:'Completed',home_score:null,away_score:100}),null);
});
test('cancelled source pairings do not become upcoming rounds, byes remain represented',()=>{
 const rows=[{status:'Cancelled',round_number:4},{status:'Completed',round_number:1},{status:'Scheduled',round_number:3}];
 assert.deepEqual(scrabbleRounds(rows,[{standings:{byes:[{round:2}]}}]),[1,2,3]);
 assert.equal(scrabbleDefaultRound(rows),3);
});
test('official badge requires publication, submitted completed scores remain provisional',()=>{
 assert.equal(scrabbleResultLabel({status:'Completed',games_result_status:'official'}),'Provisional');
 assert.equal(scrabbleResultLabel({status:'Completed',games_result_status:'official',games_result_published_at:'2026-10-05'}),'Official');
 assert.equal(scrabbleResultLabel({status:'Completed',games_result_status:'submitted'}),'Provisional');
});
