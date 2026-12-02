import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareHomepageMatches} from '../../src/lib/homepagePresentation.js';
test('past scheduled fixtures cannot become upcoming homepage cards',()=>{
 const result=prepareHomepageMatches({upcoming_matches:[{id:'past',status:'Scheduled',match_date:'2026-09-01'},{id:'next',status:'Scheduled',match_date:'2026-09-30'}],completed_matches:[{id:'final',status:'Completed'}]},new Date('2026-09-30T08:00:00Z'));
 assert.equal(result.upcoming.length,1); assert.equal(result.hero.id,'next'); assert.equal(result.label,'NEXT MATCH');
});
test('a completed hero is labelled as a result independently of tournament status',()=>{
 const result=prepareHomepageMatches({completed_matches:[{id:'final',status:'full_time'}],tournaments:[{status:'Live'}]},new Date('2026-09-30T08:00:00Z'));
 assert.equal(result.label,'LATEST RESULT');
});
