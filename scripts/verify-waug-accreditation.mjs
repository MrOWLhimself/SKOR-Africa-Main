import assert from 'node:assert/strict';
import {WAUG_ACCREDITED_IDS,publicAccreditation} from '../src/lib/waugAccreditation.js';
assert.equal(WAUG_ACCREDITED_IDS.size,23);
const accredited={id:'7dc87b62-e163-42b0-bb2d-4d108b2676a2',name:'OAU'},pending={id:'99e21118-97f9-42f6-b31c-db2f944c2218',name:'MOUAU'};
assert.deepEqual(publicAccreditation('institutions',{rows:[accredited,pending],total:2}),{rows:[accredited],total:1});
assert.equal(publicAccreditation('home',{institutions:[accredited,pending],counts:{institutions:30,athletes:388}}).counts.institutions,23);
assert.equal(publicAccreditation('lookup',{institutions:[accredited,pending]}).institutions.length,1);
const results={rows:[{institution_id:pending.id}]};assert.equal(publicAccreditation('results',results),results);
console.log('Accreditation checks passed: 23 universities, public directories filtered, source results preserved.');
