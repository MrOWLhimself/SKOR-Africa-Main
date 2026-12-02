import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateClubHistory,clubMatchHasPublishedResult} from '../../src/lib/clubStatsEngine.js';
test('club history excludes incomplete scores and unpublished Games results',()=>{
 const m={status:'Completed',home_score:0,away_score:0};
 assert.equal(clubMatchHasPublishedResult(m),true);
 assert.equal(clubMatchHasPublishedResult({...m,away_score:null}),false);
 assert.equal(clubMatchHasPublishedResult({...m,waug_event_id:'games',games_result_status:'submitted'}),false);
 assert.equal(clubMatchHasPublishedResult({...m,waug_event_id:'games',games_result_status:'official',games_result_published_at:'2026-10-03'}),true);
});
test('a corrected match score replaces stale standings when fixture counts agree',()=>{
 const result=aggregateClubHistory({club:{id:'club'},teams:[{id:'home',club_id:'club',tournament_id:'cup'}],standings:[{team_id:'home',tournament_id:'cup',played:1,won:0,drawn:1,goals_for:9,goals_against:9}],matches:[{id:'m',tournament_id:'cup',home_team_id:'home',away_team_id:'away',status:'Completed',home_score:2,away_score:1}],tournaments:[{id:'cup',name:'Cup'}]});
 assert.equal(result.rows[0].played,1);
 assert.equal(result.rows[0].won,1);
 assert.equal(result.rows[0].goals_for,2);
 assert.equal(result.rows[0].goals_against,1);
});
