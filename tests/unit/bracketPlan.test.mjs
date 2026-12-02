import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBracketPlan,bracketScopes} from '../../src/lib/bracketPlan.js';

function paths(plan) {
 const ancestry=new Map();
 for(const m of plan.matches){
  const from=s=>s.rank?[s.group_name+':'+s.rank]:ancestry.get(s.winner || s.loser);
  ancestry.set(m.key,[...from(m.home),...from(m.away)]);
 }
 return ancestry;
}
test('top four and top eight seed paths',()=>{
 for(const n of [4,8]){
  const p=buildBracketPlan({scopes:bracketScopes('top'+n)});
  assert.equal(p.matches.length,n-1);
  assert.equal(new Set(paths(p).get('FINAL')).size,n);
  assert.deepEqual(p.matches.filter(m=>m.round===1).map(m=>[m.home.rank,m.away.rank]),n===4?[[1,4],[2,3]]:[[1,8],[4,5],[2,7],[3,6]]);
 }
});
test('Champions League: 8 direct + 8 playoff winners; no double entry',()=>{
 const p=buildBracketPlan({scopes:bracketScopes('champions',{playoff_draw:'position'})});
 assert.equal(p.matches.filter(m=>m.round===0).length,8);
 assert.equal(p.matches.filter(m=>m.round===1).length,8);
 assert.equal(p.matches.length,23);
 for(const m of p.matches.filter(m=>m.round===1))assert.ok(m.home.rank<=8 && m.away.winner);
 assert.equal(new Set(paths(p).get('FINAL')).size,24);
});
test('FUOYE: 3 direct + 5 playoff winners into 8; tables stay separate for playoffs',()=>{
 const p=buildBracketPlan({scopes:[
 {group_name:'Oye Campus',direct_qualifiers:2,playoff_rank_start:3,playoff_rank_end:8,playoff_draw:'position'},
 {group_name:'Ikole Campus',direct_qualifiers:1,playoff_rank_start:2,playoff_rank_end:5,playoff_draw:'random'}
 ]});
 assert.equal(p.field,8);assert.equal(p.matches.length,12);
 assert.equal(new Set(paths(p).get('FINAL')).size,13);
 for(const m of p.matches.filter(m=>m.round===0))assert.equal(m.home.group_name,m.away.group_name);
});
test('manual playoff and knockout choices preserved',()=>{
 const scopes=[{group_name:'',direct_qualifiers:2,playoff_rank_start:3,playoff_rank_end:6,playoff_draw:'manual',playoff_pairs:[[3,5],[4,6]]}];
 const p=buildBracketPlan({scopes,method:'manual',manualOrder:[0,2,1,3],thirdPlace:true});
 assert.deepEqual(p.matches.slice(0,2).map(m=>[m.home.rank,m.away.rank]),[[3,5],[4,6]]);
 assert.equal(p.matches[2].away.winner,'PO1');
 assert.equal(p.matches.at(-2).home.loser,'SF1');
 assert.equal(p.matches.at(-1).round_name,'Final');
 assert.throws(()=>buildBracketPlan({scopes,method:'manual',manualOrder:[0,0,1,3]}));
});
test('eight groups cannot rematch before final',()=>{
 const p=buildBracketPlan({scopes:bracketScopes('groups',{},'ABCDEFGH'.split('')),protectedGroups:true});
 for(const [key,teams] of paths(p))if(key!=='FINAL')assert.equal(new Set(teams.map(t=>t.split(':')[0])).size,teams.length);
});
test('invalid fields, overlaps and missing organiser choice fail',()=>{
 assert.throws(()=>buildBracketPlan({scopes:bracketScopes('champions')}));
 assert.throws(()=>buildBracketPlan({scopes:[{group_name:'',direct_qualifiers:5}]}));
 assert.throws(()=>buildBracketPlan({scopes:[{group_name:'',direct_qualifiers:4,playoff_rank_start:3,playoff_rank_end:6,playoff_draw:'position'}]}));
});
test('two playoff rounds: round-1 winners meet in pairs, only round-2 winners reach the quarter-finals',()=>{
 // 5 direct + positions 6-17 (12 teams, 6 games) -> 3 second-round games -> 3 winners; 5 + 3 = 8.
 const p=buildBracketPlan({scopes:[{group_name:'',direct_qualifiers:5,playoff_rank_start:6,playoff_rank_end:17,playoff_draw:'position',playoff_rounds:2}]});
 const r1=p.matches.filter(m=>m.round===0), r2=p.matches.filter(m=>m.round===1), qf=p.matches.filter(m=>m.round_name==='Quarter-finals');
 assert.equal(r1.length,6); assert.equal(r2.length,3); assert.equal(qf.length,4);
 assert.deepEqual(r2.map(m=>[m.home.winner,m.away.winner]),[['PO1','PO2'],['PO3','PO4'],['PO5','PO6']]);
 assert.ok(r1.every(m=>m.round_name==='Playoffs round 1') && r2.every(m=>m.round_name==='Playoffs round 2'));
 assert.ok(qf.every(m=>m.round===2));
 const fromQf=qf.flatMap(m=>[m.home,m.away]).filter(s=>s.winner).map(s=>s.winner).sort();
 assert.deepEqual(fromQf,['PO7','PO8','PO9']);
 assert.equal(new Set(paths(p).get('FINAL')).size,17);
 // 2 direct + 3 second-round winners = 5: not a valid knockout field.
 assert.throws(()=>buildBracketPlan({scopes:[{group_name:'',direct_qualifiers:2,playoff_rank_start:3,playoff_rank_end:14,playoff_draw:'position',playoff_rounds:2}]}),/4, 8, 16 or 32/);
 // 6 first-round games cannot make 3 rounds (6 is not a multiple of 4).
 assert.throws(()=>buildBracketPlan({scopes:[{group_name:'',direct_qualifiers:5,playoff_rank_start:6,playoff_rank_end:17,playoff_draw:'position',playoff_rounds:3}]}),/multiple of 4/);
});
