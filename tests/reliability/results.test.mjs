import test from 'node:test';import assert from 'node:assert/strict';
import {footballGoalSummary} from '../../src/lib/footballResults.js';
test('post-match awards retain played goals and separately count official award goals',()=>{
 assert.deepEqual(footballGoalSummary([{status:'Completed',result_type:'awarded',home_score:3,away_score:0,awarded_decision:{original_home_score:1,original_away_score:2}}]),{playedGoals:3,awardedGoals:3,playedMatches:1,awardedMatches:1});
});
test('walkovers add no played goals or appearances',()=>{
 assert.deepEqual(footballGoalSummary([{status:'Completed',result_type:'walkover',home_score:3,away_score:0}]),{playedGoals:0,awardedGoals:3,playedMatches:0,awardedMatches:1});
});
test('unfinished matches do not contribute',()=>assert.equal(footballGoalSummary([{status:'Live',home_score:2,away_score:1}]).playedGoals,0));
