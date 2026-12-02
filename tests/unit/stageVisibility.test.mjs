import {test} from 'node:test';import assert from 'node:assert/strict';
import {publicStageProjection} from '../../src/lib/stageVisibility.js';
import {knockoutPreparation} from '../../src/lib/knockoutPreparation.js';
const stages=[{id:'g',stage_type:'group',is_current:true,order_index:0},{id:'k',stage_type:'knockout',status:'Draft',order_index:1}];
test('prepared knockout stays private while any group fixture is unfinished',()=>{
 const p=publicStageProjection(stages,[{id:'a',stage:'Group Stage',status:'Completed'},{id:'b',stage:'Group Stage',status:'Scheduled'},{id:'ko',stage:'knockout',status:'Scheduled'}]);
 assert.equal(p.current.id,'g');assert.deepEqual(p.matches.map(x=>x.id),['a','b']);assert.deepEqual(p.stages.map(x=>x.id),['g']);
});
test('empty groups do not expose a prepared knockout',()=>assert.equal(publicStageProjection(stages,[]).stages.length,1));
test('completed groups allow knockout and keep group history',()=>{
 const p=publicStageProjection([{...stages[0],is_current:false,status:'Completed'},{...stages[1],is_current:true,status:'Active'}],[{stage:'Group Stage',status:'Completed'},{stage:'knockout',status:'Scheduled'}]);
 assert.equal(p.current.id,'k');assert.equal(p.matches.length,2);assert.equal(p.stages.length,2);
});
test('early-bracket tournaments publish saved knockout fixtures while groups are pending',()=>{
 const p=publicStageProjection([stages[0],{...stages[1],status:'Upcoming'}],[{id:'a',stage:'Group Stage',status:'Scheduled'},{id:'ko',stage:'knockout',status:'Scheduled',stage_id:'k'}],{earlyBracket:true});
 assert.deepEqual(p.matches.map(x=>x.id),['a','ko']);assert.deepEqual(p.stages.map(x=>x.id),['g','k']);assert.equal(p.current.id,'g');
});
test('fixtures in a draft knockout stage stay private while groups are pending',()=>{
 const p=publicStageProjection(stages,[{id:'a',stage:'Group Stage',status:'Scheduled'},{id:'ko',stage:'Round of 16',status:'Scheduled',stage_id:'k',home_team_name:'Real Team A',away_team_name:'Real Team B'}]);
 assert.deepEqual(p.matches.map(x=>x.id),['a']);assert.deepEqual(p.stages.map(x=>x.id),['g']);
});
test('standalone knockout editions remain visible',()=>assert.equal(publicStageProjection([stages[1]],[{stage:'knockout',status:'Scheduled'}]).matches.length,1));
test('16-team preparation includes quarter-finals, semi-finals, final and third place',()=>{
 const pairs=Array.from({length:8},(_,i)=>({home:{group_name:`G${i}`},away:{group_name:`G${i+1}`}}));
 const matches=knockoutPreparation(pairs,true);assert.equal(matches.length,16);
 assert.equal(matches.filter(m=>m.round_name==='Quarter-finals').length,4);assert.equal(matches.filter(m=>m.round_name==='Semi-finals').length,2);
 assert.ok(matches.every(m=>!m.home_team_id&&!m.away_team_id));assert.equal(new Set(matches.map(m=>m.match_label)).size,16);
});
