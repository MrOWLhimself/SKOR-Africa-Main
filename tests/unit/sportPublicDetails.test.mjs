import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreUnits,unitLabel,resultLabel,drawRounds} from '../../src/lib/sportPublicDetails.js';
test('canonical engine periods replace stale mirrored units and preserve zero',()=>{
 const match={status:'Completed',games_score_units:[{home_score:99,away_score:99}]};
 const units=scoreUnits(match,{result_status:'verified',units:[{unit_number:2,unit_type:'quarter',home_score:0,away_score:6},{unit_number:1,unit_type:'quarter',home_score:12,away_score:10}]});
 assert.deepEqual(units.map(u=>[u.number,u.home,u.away]),[[1,12,10],[2,0,6]]);
 assert.equal(unitLabel('Basketball',units[0]),'Q1');assert.equal(unitLabel('Volleyball',{number:2}),'Set 2');assert.equal(unitLabel('Squash',{number:3}),'Game 3');
});
test('draft or reviewed results hide units, official label requires publication',()=>{
 const match={status:'Completed',games_score_units:[{home_score:25,away_score:20}],games_result_status:'draft'};
 assert.equal(scoreUnits(match).length,0);
 assert.equal(scoreUnits({...match,games_result_status:'under_review'}).length,0);
 assert.equal(scoreUnits({...match,status:'Live'}).length,1);
 assert.equal(resultLabel({...match,games_result_status:'official'}),'Verified');
 assert.equal(resultLabel({...match,games_result_status:'official',games_result_published_at:'2026-10-05T12:00:00Z'}),'Official');
});
test('draws group confirmed category/rounds and retain progression without inventing matches',()=>{
 const matches=[{id:'a',status:'Scheduled'},{id:'b',status:'Scheduled'},{id:'c',status:'Cancelled'}];
 const rounds=drawRounds(matches,[{match_id:'a',gender:'male',category:'singles',stage:'Semi-final',round_number:1,next_match_id:'b',next_slot:'home'},{match_id:'b',gender:'male',category:'singles',stage:'Final',round_number:2}]);
 assert.equal(rounds.length,2);assert.equal(rounds[0].round,'Semi-final');assert.equal(rounds[0].matches[0].sport_detail.next_match_id,'b');assert.equal(rounds.flatMap(r=>r.matches).length,2);
 assert.equal(drawRounds([{id:'unknown',status:'Scheduled'}])[0].round,'Round to be confirmed');
});
