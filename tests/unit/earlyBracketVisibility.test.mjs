import test from 'node:test';
import assert from 'node:assert/strict';
import {publicStageProjection} from '../../src/lib/stageVisibility.js';
import {projectPublicTournament} from '../../src/lib/publicTournamentProjection.js';
const stages=[{id:'g',stage_type:'group',is_current:true},{id:'k',stage_type:'knockout',status:'upcoming'}];
const knockout={id:'ko',stage_id:'stage-projection-k',stage:'knockout',status:'Scheduled',round_name:'Round of 16',home_team_name:'A1',away_team_name:'B2'};
test('unfinished groups do not hide saved knockout fixtures or stages',()=>{
 const result=publicStageProjection(stages,[{id:'g1',stage:'Group Stage',status:'Scheduled'},knockout]);
 assert.equal(result.matches.length,2);assert.equal(result.stages.length,2);assert.equal(result.groupPending,true);
});
test('cancelled group matches are terminal',()=>{
 assert.equal(publicStageProjection(stages,[{stage:'Group Stage',status:'Cancelled'},knockout]).groupPending,false);
});
test('canonical public projection rebuilds missing bracket history using projected stage IDs',()=>{
 const result=projectPublicTournament({all_stages:stages,stage_history:[],players:[],standings:[]},[knockout],[],[]);
 assert.equal(result.fixtures.length,1);assert.equal(result.stage_history.find(r=>r.stage.id==='k').matches[0].id,'ko');
});
test('missing knockout stage metadata is recovered from saved fixtures',()=>{
 const result=projectPublicTournament({all_stages:[stages[0]],players:[],standings:[]},[knockout],[],[]);
 assert.equal(result.stage_history.find(r=>r.stage.stage_type==='knockout').matches.length,1);
});
