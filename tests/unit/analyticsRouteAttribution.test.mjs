import test from 'node:test';
import assert from 'node:assert/strict';
import {getEntityFromPath,getPageType} from '../../src/utils/analytics.js';
test('competition slug and historic competition route keep their competition identity',()=>{
 for(const path of ['/competition/tasfued-freshers-cup','/site/competition/tasfued-freshers-cup'])assert.deepEqual(getEntityFromPath(path,''),{entity_type:'competition',entity_id:'tasfued-freshers-cup'});
});
test('canonical tournament slug visits are attributed even without a query ID',()=>{
 assert.deepEqual(getEntityFromPath('/tournament/tasfued-freshers-cup-2026-6p0n',''),{entity_type:'tournament',entity_id:'tasfued-freshers-cup-2026-6p0n'});
 assert.deepEqual(getEntityFromPath('/tournament','?id=t1'),{entity_type:'tournament',entity_id:'t1'});
 assert.equal(getEntityFromPath('/tournament/register','').entity_id,'');
});
test('match routes prioritize the fixture, rather than its tournament',()=>{
 for(const path of ['/match-day','/matchday','/match-event','/match-centre'])assert.deepEqual(getEntityFromPath(path,'?tournament=t1&match=m1'),{entity_type:'match',entity_id:'m1'});
 assert.deepEqual(getEntityFromPath('/matches/m1',''),{entity_type:'match',entity_id:'m1'});
 assert.equal(getPageType('/matches/m1'),'match');
 assert.deepEqual(getEntityFromPath('/match-day','?id=m1'),{entity_type:'match',entity_id:'m1'});
});
test('unrelated URLs mentioning a competition do not become competition visits',()=>{
 for(const path of ['/login','/organizer/competition','/search'])assert.deepEqual(getEntityFromPath(path,'?competition=tasfued_freshers_cup'),{entity_type:'',entity_id:''});
});
